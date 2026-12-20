from __future__ import annotations

import json
import sys
from pathlib import Path

RISK_ENGINE_DIR = Path(__file__).resolve().parents[1] / "lambdas" / "risk_engine"
if str(RISK_ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(RISK_ENGINE_DIR))

from handler import lambda_handler  # noqa: E402
from recovery import (  # noqa: E402
    OFFICIAL_REFERENCES,
    apply_policy_gate,
    build_recovery_snapshot,
    effective_speed_kmh,
    evaluate_feed_confidence,
    is_catchup_feasible,
    is_transfer_feasible,
    minimum_transfer_time_mins,
    segment_travel_quantiles_mins,
)


def test_effective_speed_and_quantiles_under_dense_fog():
    v_clear = effective_speed_kmh(80.0, 2000.0)
    v_fog = effective_speed_kmh(80.0, 200.0)
    assert v_clear == 80.0
    assert v_fog < v_clear

    q_fog = segment_travel_quantiles_mins(60.0, v_fog, fog_intensity=0.8, zone_variance=0.2)
    assert q_fog["p50Mins"] < q_fog["p90Mins"] < q_fog["p95Mins"]


def test_transfer_and_catchup_predicates():
    tau_xfer = minimum_transfer_time_mins(walk_mins=4.0, fob_stairs=1, door_buffer_mins=2.0, crowd_load=0.2)
    assert tau_xfer == 8.3
    assert is_transfer_feasible(10.0, tau_xfer, 22.0, sigma_margin_mins=2.0) is True
    assert is_transfer_feasible(10.0, tau_xfer, 18.0, sigma_margin_mins=2.0) is False

    # Downstream intercept at BNC for LTT -> SBC/BNC -> TUP
    assert is_catchup_feasible(15.0, 3.0, 22.0, tau_close_mins=2.0) is True
    assert is_catchup_feasible(19.0, 3.0, 22.0, tau_close_mins=2.0) is False


def test_policy_gate_enforces_irctc_cutoffs_and_safe_hold():
    flags_cutoff = apply_policy_gate("BOARDING_SHIFT", hours_to_departure=12.0, fob_slack_mins=3.0, has_fob=True)
    assert "ADVISORY_ONLY" in flags_cutoff
    assert "VERIFY_WITH_TTE" in flags_cutoff
    assert "CUTOFF_RISK" in flags_cutoff
    assert "HIGH_RISK_TRANSFER" in flags_cutoff

    flags_safe_hold = apply_policy_gate("SAFE_HOLD", transit_closed=True)
    assert "SAFE_HOLD_REQUIRED" in flags_safe_hold


def test_feed_freshness_confidence_bands():
    assert evaluate_feed_confidence(15_000, coverage=1.0) == "HIGH"
    assert evaluate_feed_confidence(180_000, coverage=1.0) == "DEGRADED"
    assert evaluate_feed_confidence(900_000, coverage=1.0) == "ABSTAIN"
    assert evaluate_feed_confidence(10_000, coverage=1.0, missing_core=True) == "ABSTAIN"


def test_ltt_sbc_bnc_tup_recovery_caps_at_three_cards_and_emits_official_refs():
    snap = build_recovery_snapshot(
        {
            "origin": "SBC",
            "destination": "TUP",
            "baseSpeedKmh": 72,
            "visibilityMeters": 450,
            "walkMins": 4,
            "fobStairs": 1,
            "candidates": [
                {
                    "id": "bnc-intercept",
                    "kind": "DOWNSTREAM_INTERCEPT",
                    "title": "Intercept at Bengaluru Cantt (BNC) via Suburban EMU",
                    "trainNo": "12677",
                    "interceptStation": "BNC",
                    "distanceKm": 4.5,
                    "p50SlackMins": 14.0,
                    "p90SlackMins": 6.0,
                    "hoursToDeparture": 8.0,
                },
                {
                    "id": "direct-next",
                    "kind": "DIRECT_TRANSFER",
                    "title": "Next Intercity Express from SBC",
                    "trainNo": "16381",
                    "distanceKm": 240.0,
                    "p50SlackMins": 35.0,
                    "p90SlackMins": 22.0,
                    "hoursToDeparture": 30.0,
                },
                {
                    "id": "alt-rake",
                    "kind": "ALTERNATE_TRAIN",
                    "title": "Alternate Salem-Coimbatore Rake",
                    "trainNo": "11013",
                    "distanceKm": 245.0,
                    "p50SlackMins": 24.0,
                    "p90SlackMins": 12.0,
                    "hoursToDeparture": 26.0,
                },
                {
                    "id": "extra-4",
                    "kind": "DIRECT_TRANSFER",
                    "title": "Late Night Passenger",
                    "trainNo": "06551",
                    "distanceKm": 250.0,
                    "p50SlackMins": 10.0,
                    "p90SlackMins": -5.0,
                    "reversals": 2,
                    "hoursToDeparture": 30.0,
                },
            ],
        },
        data_freshness_ms=25_000,
    )

    assert snap["confidence_band"] == "HIGH"
    assert len(snap["suggestions"]) == 3
    assert "ADVISORY_ONLY" in snap["policy_flags"]
    assert "CUTOFF_RISK" in snap["policy_flags"]
    assert snap["official_references"] == OFFICIAL_REFERENCES


def test_zero_viable_candidates_returns_safe_hold_required():
    snap = build_recovery_snapshot(
        {
            "origin": "CNB",
            "destination": "NDLS",
            "candidates": [{"id": "closed", "transitClosed": True}],
        }
    )
    assert len(snap["suggestions"]) == 1
    assert snap["suggestions"][0]["kind"] == "SAFE_HOLD"
    assert "SAFE_HOLD_REQUIRED" in snap["policy_flags"]


def test_handler_recovery_endpoints_idempotency_and_etag():
    post_event = {
        "httpMethod": "POST",
        "path": "/v1/suggestions/recovery",
        "headers": {"Idempotency-Key": "idem-test-001"},
        "body": json.dumps({"origin": "NDLS", "destination": "CNB", "candidates": []}),
    }
    resp1 = lambda_handler(post_event, None)
    resp2 = lambda_handler(post_event, None)
    assert resp1["statusCode"] == 200
    assert resp2["statusCode"] == 200
    body1 = json.loads(resp1["body"])
    body2 = json.loads(resp2["body"])
    assert body1["snapshot_id"] == body2["snapshot_id"]

    snap_id = body1["snapshot_id"]
    get_resp = lambda_handler(
        {"httpMethod": "GET", "path": f"/v1/snapshots/{snap_id}", "headers": {}},
        None,
    )
    assert get_resp["statusCode"] == 200

    not_modified = lambda_handler(
        {
            "httpMethod": "GET",
            "path": f"/v1/snapshots/{snap_id}",
            "headers": {"If-None-Match": f'"{snap_id}"'},
        },
        None,
    )
    assert not_modified["statusCode"] == 304

    health = lambda_handler({"httpMethod": "GET", "path": "/v1/health/feeds"}, None)
    assert health["statusCode"] == 200
    assert json.loads(health["body"])["confidence_band"] == "HIGH"
