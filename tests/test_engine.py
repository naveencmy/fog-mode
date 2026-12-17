import copy
import json
import math
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine.engine import evaluate_connection  # noqa: E402

EXPECTED_KEYS = {
    "tripId",
    "status",
    "riskScore",
    "effectiveBufferMins",
    "rawBufferMins",
    "platformPenaltyMins",
    "adjustedTransferMins",
    "fogVelocityPenaltyMins",
    "mobilityMultiplier",
    "reasons",
    "fallback",
}

EXPECTED_FALLBACK_KEYS = {
    "trainNo",
    "name",
    "departure",
    "platform",
    "bufferAfterArrivalMins",
}


def make_trip(**overrides):
    trip = {
        "tripId": "TRIP-001",
        "train1No": "12301",
        "train2No": "12423",
        "stationCode": "NDLS",
        "fromPlatform": 1,
        "toPlatform": 4,
        "estimatedArrival": "10:00",
        "scheduledDeparture": "10:45",
        "mobility": "standard",
        "recentSpeedsKmh": [55.0, 58.0, 60.0],
        "inFogCorridor": False,
        "currentHourIst": 10,
    }
    trip.update(overrides)
    return trip


def make_station_data(**overrides):
    station_data = {
        "transferMatrix": {"1-4": 10},
        "fallbacks": [
            {
                "trainNo": "12305",
                "name": "Rajdhani Alt",
                "departure": "11:15",
                "platform": 2,
            },
            {
                "trainNo": "12309",
                "name": "Shatabdi Express",
                "departure": "12:00",
                "platform": 5,
            },
        ],
    }
    station_data.update(overrides)
    return station_data


def test_safe_daytime_transfer():
    trip = make_trip(estimatedArrival="10:00", scheduledDeparture="10:45")
    station = make_station_data()

    res = evaluate_connection(trip, station)

    assert set(res.keys()) == EXPECTED_KEYS
    assert res["tripId"] == "TRIP-001"
    assert res["status"] == "SAFE"
    assert isinstance(res["riskScore"], int) and not isinstance(res["riskScore"], bool)
    assert 5 <= res["riskScore"] <= 35
    assert res["rawBufferMins"] == 45
    assert res["platformPenaltyMins"] == 10
    assert res["adjustedTransferMins"] == 10
    assert res["fogVelocityPenaltyMins"] == 0
    assert res["effectiveBufferMins"] == 35
    assert res["mobilityMultiplier"] == 1.0
    assert isinstance(res["reasons"], list) and len(res["reasons"]) >= 1
    assert res["fallback"] is None
    assert json.loads(json.dumps(res)) == res


def test_same_platform_and_symmetric_transfer_matrix():
    # Same-platform omitted from transferMatrix -> max(2, 0) == 2
    trip_same = make_trip(fromPlatform=3, toPlatform=3, estimatedArrival="10:00", scheduledDeparture="10:30")
    res_same = evaluate_connection(trip_same, make_station_data(transferMatrix={}))
    assert res_same["platformPenaltyMins"] == 2
    assert res_same["adjustedTransferMins"] == 2
    assert res_same["effectiveBufferMins"] == 28
    assert res_same["status"] == "SAFE"

    # Cross-platform omitted from transferMatrix -> max(2, abs(1 - 4) * 2) == 6
    trip_default = make_trip(fromPlatform=1, toPlatform=4, estimatedArrival="10:00", scheduledDeparture="10:35")
    res_default = evaluate_connection(trip_default, make_station_data(transferMatrix={}))
    assert res_default["platformPenaltyMins"] == 6

    # Symmetric reverse lookup "2-5" when fromPlatform=5, toPlatform=2
    trip_rev = make_trip(fromPlatform=5, toPlatform=2, estimatedArrival="10:00", scheduledDeparture="10:40")
    res_rev = evaluate_connection(trip_rev, make_station_data(transferMatrix={"2-5": 9}))
    assert res_rev["platformPenaltyMins"] == 9
    assert res_rev["effectiveBufferMins"] == 31

    # Direct key takes precedence over reverse key when both exist
    res_direct = evaluate_connection(
        trip_rev, make_station_data(transferMatrix={"5-2": 4, "2-5": 9})
    )
    assert res_direct["platformPenaltyMins"] == 4


def test_luggage_penalty_turns_safe_into_at_risk():
    station = make_station_data(transferMatrix={"1-4": 10}, fallbacks=[])
    trip_std = make_trip(estimatedArrival="10:00", scheduledDeparture="10:35", mobility="standard")
    trip_lug = make_trip(estimatedArrival="10:00", scheduledDeparture="10:35", mobility="luggage")

    res_std = evaluate_connection(trip_std, station)
    res_lug = evaluate_connection(trip_lug, station)

    assert res_std["status"] == "SAFE"
    assert res_std["effectiveBufferMins"] == 25

    assert res_lug["status"] == "AT_RISK"
    assert 45 <= res_lug["riskScore"] <= 75
    assert res_lug["mobilityMultiplier"] == 1.3
    assert res_lug["platformPenaltyMins"] == 10
    assert res_lug["adjustedTransferMins"] == 13
    assert res_lug["effectiveBufferMins"] == 22
    assert any("luggage" in r.lower() for r in res_lug["reasons"])


def test_wheelchair_multiplier_turns_at_risk_into_critical():
    station = make_station_data(transferMatrix={"1-4": 10}, fallbacks=[])
    trip_std = make_trip(estimatedArrival="10:00", scheduledDeparture="10:25", mobility="standard")
    trip_wc = make_trip(estimatedArrival="10:00", scheduledDeparture="10:25", mobility="wheelchair")

    res_std = evaluate_connection(trip_std, station)
    res_wc = evaluate_connection(trip_wc, station)

    assert res_std["status"] == "AT_RISK"
    assert res_std["effectiveBufferMins"] == 15

    assert res_wc["status"] == "CRITICAL"
    assert 80 <= res_wc["riskScore"] <= 99
    assert res_wc["mobilityMultiplier"] == 1.8
    assert res_wc["platformPenaltyMins"] == 10
    assert res_wc["adjustedTransferMins"] == 18
    assert res_wc["effectiveBufferMins"] == 7
    assert any("wheelchair" in r.lower() for r in res_wc["reasons"])


@pytest.mark.parametrize(
    ("speeds", "hour", "expected_penalty"),
    [
        ([20.0, 20.0, 20.0], 23, 28),
        ([5.0, 5.0, 5.0], 0, 35),
        ([0.0, 0.0, 0.0], 3, 35),
        ([31.0, 33.0, 35.0], 4, 12),
        ([34.0, 34.0, 34.0], 6, 11),
        ([34.9, 34.9, 34.9], 1, 10),
        ([34.9999, 34.9999, 34.9999], 1, 10),
    ],
)
def test_night_fog_velocity_decay_triggers_and_clamps(speeds, hour, expected_penalty):
    trip = make_trip(
        estimatedArrival="01:00",
        scheduledDeparture="01:45",
        inFogCorridor=True,
        currentHourIst=hour,
        recentSpeedsKmh=speeds,
    )
    res = evaluate_connection(trip, make_station_data(transferMatrix={"1-4": 10}, fallbacks=[]))

    assert res["fogVelocityPenaltyMins"] == expected_penalty
    assert res["effectiveBufferMins"] == 45 - 10 - expected_penalty
    assert any("fog" in r.lower() for r in res["reasons"])


@pytest.mark.parametrize(
    ("in_fog", "hour", "speeds"),
    [
        (False, 2, [15.0, 15.0, 15.0]),
        (True, 7, [15.0, 15.0, 15.0]),
        (True, 22, [15.0, 15.0, 15.0]),
        (True, 2, [35.0, 35.0, 35.0]),
        (True, 2, [40.0, 45.0, 50.0]),
        (True, 2, []),
    ],
)
def test_night_fog_velocity_decay_non_triggers(in_fog, hour, speeds):
    trip = make_trip(
        estimatedArrival="01:00",
        scheduledDeparture="01:45",
        inFogCorridor=in_fog,
        currentHourIst=hour,
        recentSpeedsKmh=speeds,
    )
    res = evaluate_connection(trip, make_station_data(transferMatrix={"1-4": 10}, fallbacks=[]))
    assert res["fogVelocityPenaltyMins"] == 0
    assert not any("fog" in r.lower() for r in res["reasons"])


@pytest.mark.parametrize(
    ("arrival", "departure", "expected_raw"),
    [
        ("23:45", "00:30", 45),
        ("23:59", "00:00", 1),
        ("00:00", "00:00", 0),
        ("12:00", "23:59", 719),
        ("14:20", "14:00", -20),
        ("14:00", "02:00", -720),  # exact 12h boundary: does not wrap
        ("14:00", "01:59", 719),   # -721 < -720: wraps +24h
        ("2026-12-17T23:45:00", "2026-12-18T00:30:00", 45),
        ("2026-12-17t10:00:00", "2026-12-17t10:45:00", 45),
        ("2026-12-17 10:00:00", "2026-12-17 10:45:00", 45),
        ("2026-12-17T14:20:00", "2026-12-17T14:00:00", -20),
        ("2026-12-17T15:00:00", "2026-12-17T01:00:00", -840),
        ("2026-12-17T23:45:00Z", "2026-12-18T00:30:00Z", 45),
        ("2026-12-17T23:45:00+05:30", "2026-12-17T19:00:00Z", 45),
        ("2026-12-17T10:00:00", "2026-12-17T10:30:30", 30.5),
        ("2026-12-17T10:00:00.500000", "2026-12-17T10:30:30.500000", 30.5),
        ("2026-12-17T10:00:00", "2026-12-17T10:30:00.500000", 1800.5 / 60.0),
    ],
)
def test_midnight_wrap_around_negative_buffer_and_iso8601(arrival, departure, expected_raw):
    trip = make_trip(estimatedArrival=arrival, scheduledDeparture=departure)
    res = evaluate_connection(trip, make_station_data(transferMatrix={"1-4": 10}, fallbacks=[]))
    assert res["rawBufferMins"] == pytest.approx(expected_raw)
    assert res["effectiveBufferMins"] == pytest.approx(expected_raw - 10)


def test_fallback_selection_and_wrap_around_and_non_critical_none():
    station = make_station_data(
        transferMatrix={"1-4": 10},
        fallbacks=[
            {"trainNo": "EARLY", "name": "Too Soon", "departure": "10:20", "platform": 2},
            {"trainNo": "EDGE", "name": "One Min Short", "departure": "10:31", "platform": 2},
            {"trainNo": "LATER", "name": "Later Express", "departure": "12:00", "platform": 5},
            {"trainNo": "BEST", "name": "Earliest Qualifying", "departure": "10:32", "platform": 3},
            {"trainNo": "TIE", "name": "Same Time Tie", "departure": "10:32", "platform": 4},
        ],
    )
    # CRITICAL with fog=22, adjusted=10 -> required_mins = 32 -> skips 10:20 (20m) & 10:31 (31m), picks BEST 10:32 (32m)
    trip_crit = make_trip(
        estimatedArrival="10:00",
        scheduledDeparture="10:15",
        inFogCorridor=True,
        currentHourIst=1,
        recentSpeedsKmh=[25.0, 25.0, 25.0],  # avg=25.0 -> round(10*1.2+10)=22
    )
    res_crit = evaluate_connection(trip_crit, station)
    assert res_crit["status"] == "CRITICAL"
    assert res_crit["fogVelocityPenaltyMins"] == 22
    assert res_crit["fallback"] is not None
    assert set(res_crit["fallback"].keys()) == EXPECTED_FALLBACK_KEYS
    assert res_crit["fallback"] == {
        "trainNo": "BEST",
        "name": "Earliest Qualifying",
        "departure": "10:32",
        "platform": 3,
        "bufferAfterArrivalMins": 32,
    }

    # Midnight wrap-around fallback: arrival 23:45, fallback 00:30 -> 45m
    station_wrap = make_station_data(
        transferMatrix={"1-4": 10},
        fallbacks=[
            {"trainNo": "SOON", "name": "Too Soon", "departure": "23:50", "platform": 2},
            {"trainNo": "MIDNIGHT", "name": "Midnight Express", "departure": "00:30", "platform": 4},
        ],
    )
    trip_wrap = make_trip(estimatedArrival="23:45", scheduledDeparture="23:55")
    res_wrap = evaluate_connection(trip_wrap, station_wrap)
    assert res_wrap["status"] == "CRITICAL"
    assert res_wrap["fallback"] == {
        "trainNo": "MIDNIGHT",
        "name": "Midnight Express",
        "departure": "00:30",
        "platform": 4,
        "bufferAfterArrivalMins": 45,
    }

    # ISO 8601 estimatedArrival with HH:MM fallback
    trip_iso = make_trip(
        estimatedArrival="2026-12-17T23:45:00+05:30",
        scheduledDeparture="2026-12-17T23:55:00+05:30",
    )
    res_iso = evaluate_connection(trip_iso, station_wrap)
    assert res_iso["status"] == "CRITICAL"
    assert res_iso["fallback"]["trainNo"] == "MIDNIGHT"
    assert res_iso["fallback"]["bufferAfterArrivalMins"] == 45

    # ISO 8601 estimatedArrival with second > 0 across midnight ("23:50:30" -> "00:20" => 29.5m)
    station_sec = make_station_data(
        transferMatrix={"1-4": 10},
        fallbacks=[
            {"trainNo": "SHORT", "name": "Half Min Short", "departure": "00:00", "platform": 2},
            {"trainNo": "QUAL", "name": "Quarter Past", "departure": "00:20", "platform": 4},
        ],
    )
    trip_sec = make_trip(
        estimatedArrival="2026-12-17T23:50:30",
        scheduledDeparture="2026-12-17T23:55:00",
    )
    res_sec = evaluate_connection(trip_sec, station_sec)
    assert res_sec["status"] == "CRITICAL"
    assert res_sec["fallback"]["trainNo"] == "QUAL"
    assert res_sec["fallback"]["bufferAfterArrivalMins"] == 29.5

    # Invalid fallback entry must still be validated even when status == "SAFE"
    with pytest.raises(ValueError):
        evaluate_connection(
            make_trip(estimatedArrival="10:00", scheduledDeparture="10:45"),
            make_station_data(
                fallbacks=[{"trainNo": "123", "name": "Bad", "departure": "25:00", "platform": 1}]
            ),
        )

    # CRITICAL with no qualifying fallback or empty fallbacks -> None
    res_none = evaluate_connection(
        trip_wrap,
        make_station_data(
            transferMatrix={"1-4": 10},
            fallbacks=[{"trainNo": "SOON", "name": "Too Soon", "departure": "23:50", "platform": 2}],
        ),
    )
    assert res_none["status"] == "CRITICAL"
    assert res_none["fallback"] is None

    res_empty = evaluate_connection(trip_wrap, make_station_data(transferMatrix={"1-4": 10}, fallbacks=[]))
    assert res_empty["fallback"] is None

    # SAFE and AT_RISK -> fallback always None even when qualifying fallbacks exist
    res_safe = evaluate_connection(
        make_trip(estimatedArrival="10:00", scheduledDeparture="10:45"), station
    )
    assert res_safe["status"] == "SAFE"
    assert res_safe["fallback"] is None

    res_risk = evaluate_connection(
        make_trip(estimatedArrival="10:00", scheduledDeparture="10:25"), station
    )
    assert res_risk["status"] == "AT_RISK"
    assert res_risk["fallback"] is None


def test_risk_score_monotonicity_and_platform_penalty_invariant():
    station = make_station_data(transferMatrix={"1-4": 10}, fallbacks=[])

    def eval_eff(eff: int):
        # raw = eff + 10 -> effective = eff
        arr = datetime(2026, 12, 17, 10, 0, 0)
        dep = arr + timedelta(minutes=eff + 10)
        trip = make_trip(
            estimatedArrival=arr.isoformat(),
            scheduledDeparture=dep.isoformat(),
        )
        return evaluate_connection(trip, station)

    # Core 1-min strict decrease in SAFE [25..45]
    safe_core = [eval_eff(e) for e in range(25, 46)]
    assert all(r["status"] == "SAFE" and 5 <= r["riskScore"] <= 35 for r in safe_core)
    assert all(
        safe_core[i]["riskScore"] > safe_core[i + 1]["riskScore"]
        for i in range(len(safe_core) - 1)
    )

    # Extended 5-min strict decrease in SAFE [25..95]
    safe_ext = [eval_eff(e) for e in range(25, 96, 5)]
    assert all(r["status"] == "SAFE" and 5 <= r["riskScore"] <= 35 for r in safe_ext)
    assert all(
        safe_ext[i]["riskScore"] > safe_ext[i + 1]["riskScore"]
        for i in range(len(safe_ext) - 1)
    )
    assert eval_eff(120)["riskScore"] == 5

    # Core 1-min strict decrease in AT_RISK [10..24]
    risk_core = [eval_eff(e) for e in range(10, 25)]
    assert all(r["status"] == "AT_RISK" and 45 <= r["riskScore"] <= 75 for r in risk_core)
    assert all(
        risk_core[i]["riskScore"] > risk_core[i + 1]["riskScore"]
        for i in range(len(risk_core) - 1)
    )

    # Core 1-min strict decrease in CRITICAL [0..9]
    crit_core = [eval_eff(e) for e in range(0, 10)]
    assert all(r["status"] == "CRITICAL" and 80 <= r["riskScore"] <= 99 for r in crit_core)
    assert all(
        crit_core[i]["riskScore"] > crit_core[i + 1]["riskScore"]
        for i in range(len(crit_core) - 1)
    )

    # Extended 5-min strict decrease in CRITICAL [-30..9] (e.g. -30, -25, ..., 5)
    crit_ext = [eval_eff(e) for e in range(-30, 10, 5)]
    assert all(r["status"] == "CRITICAL" and 80 <= r["riskScore"] <= 99 for r in crit_ext)
    assert all(
        crit_ext[i]["riskScore"] > crit_ext[i + 1]["riskScore"]
        for i in range(len(crit_ext) - 1)
    )
    assert eval_eff(-60)["riskScore"] == 99

    # Cross-band strict ordering: CRITICAL > AT_RISK > SAFE
    assert eval_eff(9)["riskScore"] > eval_eff(10)["riskScore"]
    assert eval_eff(24)["riskScore"] > eval_eff(25)["riskScore"]

    # Extreme buffer clamping (5 and 99)
    res_extreme_safe = eval_eff(500)
    assert res_extreme_safe["status"] == "SAFE" and res_extreme_safe["riskScore"] == 5
    res_extreme_crit = eval_eff(-500)
    assert res_extreme_crit["status"] == "CRITICAL" and res_extreme_crit["riskScore"] == 99

    # Float effectiveBufferMins band transitions: 9.999 -> CRITICAL (80), 24.999 -> AT_RISK (45)
    res_f_crit = evaluate_connection(
        make_trip(
            estimatedArrival="2026-12-17T10:00:00",
            scheduledDeparture="2026-12-17T10:19:59.940000",
        ),
        station,
    )
    assert res_f_crit["effectiveBufferMins"] == pytest.approx(9.999)
    assert res_f_crit["status"] == "CRITICAL"
    assert res_f_crit["riskScore"] == 80

    res_f_risk = evaluate_connection(
        make_trip(
            estimatedArrival="2026-12-17T10:00:00",
            scheduledDeparture="2026-12-17T10:34:59.940000",
        ),
        station,
    )
    assert res_f_risk["effectiveBufferMins"] == pytest.approx(24.999)
    assert res_f_risk["status"] == "AT_RISK"
    assert res_f_risk["riskScore"] == 45

    # platformPenaltyMins invariant across all mobility modes
    for mob in ("standard", "luggage", "wheelchair"):
        res = evaluate_connection(make_trip(mobility=mob), station)
        assert res["platformPenaltyMins"] == 10


@pytest.mark.parametrize(
    ("arrival", "departure"),
    [
        ("2026-12-17T10:00:00", "10:45"),
        ("10:00", "2026-12-17T10:45:00"),
        ("2026-12-17T10:00:00", "2026-12-17T10:45:00Z"),
        ("2026-12-17T10:00:00+05:30", "2026-12-17T10:45:00"),
        ("24:00", "00:30"),
        ("9:30", "10:30"),
        ("10:60", "11:00"),
        (" 10:00", "10:45"),
        ("14:00\n", "14:45"),
        ("2026-12-17T14:00:00\n", "2026-12-17T14:45:00"),
        ("12:34:56", "13:00"),
        ("+12:00", "13:00"),
        ("2026-12-17", "2026-12-18"),
        ("invalid", "10:45"),
    ],
)
def test_invalid_timestamps_raise_value_error(arrival, departure):
    trip = make_trip(estimatedArrival=arrival, scheduledDeparture=departure)
    with pytest.raises(ValueError):
        evaluate_connection(trip, make_station_data())


@pytest.mark.parametrize(
    ("trip_overrides", "station_overrides", "exc_type"),
    [
        ({"mobility": "sprint"}, {}, ValueError),
        ({"mobility": ""}, {}, ValueError),
        ({"currentHourIst": -1}, {}, ValueError),
        ({"currentHourIst": 24}, {}, ValueError),
        ({"fromPlatform": -1}, {}, ValueError),
        ({"toPlatform": -2}, {}, ValueError),
        ({"recentSpeedsKmh": [-1.0]}, {}, ValueError),
        ({"recentSpeedsKmh": [math.nan]}, {}, ValueError),
        ({"recentSpeedsKmh": [math.inf]}, {}, ValueError),
        ({"tripId": "   "}, {}, ValueError),
        ({}, {"transferMatrix": {"1-4": -5}}, ValueError),
        (
            {},
            {"fallbacks": [{"trainNo": "123", "name": "Exp", "departure": "24:00", "platform": 1}]},
            ValueError,
        ),
        (
            {},
            {"fallbacks": [{"trainNo": "", "name": "Exp", "departure": "11:00", "platform": 1}]},
            ValueError,
        ),
        ({"fromPlatform": True}, {}, TypeError),
        ({"toPlatform": False}, {}, TypeError),
        ({"currentHourIst": True}, {}, TypeError),
        ({"fromPlatform": 1.0}, {}, TypeError),
        ({"toPlatform": 4.0}, {}, TypeError),
        ({"currentHourIst": 10.0}, {}, TypeError),
        ({"inFogCorridor": 1}, {}, TypeError),
        ({"recentSpeedsKmh": [True]}, {}, TypeError),
        ({"recentSpeedsKmh": [False]}, {}, TypeError),
        ({"recentSpeedsKmh": "fast"}, {}, TypeError),
        ({}, {"transferMatrix": {"1-4": True}}, TypeError),
        ({}, {"transferMatrix": {"1-4": 10.0}}, TypeError),
        ({}, {"transferMatrix": {1: 5}}, TypeError),
        ({}, {"fallbacks": "none"}, TypeError),
        ({}, {"fallbacks": [{"trainNo": "123", "name": "Exp", "departure": "11:00", "platform": True}]}, TypeError),
        ({}, {"fallbacks": [{"trainNo": "123", "name": "Exp", "departure": "11:00", "platform": 2.0}]}, TypeError),
    ],
)
def test_invalid_values_and_types(trip_overrides, station_overrides, exc_type):
    trip = make_trip(**trip_overrides)
    station = make_station_data(**station_overrides)
    with pytest.raises(exc_type):
        evaluate_connection(trip, station)


def test_top_level_types_and_missing_keys():
    with pytest.raises(TypeError):
        evaluate_connection(["not", "a", "dict"], make_station_data())
    with pytest.raises(TypeError):
        evaluate_connection(make_trip(), "not a dict")

    for key in list(make_trip().keys()):
        bad_trip = make_trip()
        del bad_trip[key]
        with pytest.raises(KeyError):
            evaluate_connection(bad_trip, make_station_data())

    for key in ("transferMatrix", "fallbacks"):
        bad_station = make_station_data()
        del bad_station[key]
        with pytest.raises(KeyError):
            evaluate_connection(make_trip(), bad_station)

    bad_fb = make_station_data(fallbacks=[{"trainNo": "123", "name": "Exp", "departure": "11:00"}])
    with pytest.raises(KeyError):
        evaluate_connection(make_trip(), bad_fb)


def test_purity_and_determinism():
    trip = make_trip(
        estimatedArrival="23:45",
        scheduledDeparture="23:55",
        mobility="luggage",
        inFogCorridor=True,
        currentHourIst=23,
        recentSpeedsKmh=[18.0, 22.0, 20.0],
    )
    station = make_station_data(
        fallbacks=[
            {"trainNo": "12305", "name": "Night Alt", "departure": "01:00", "platform": 2}
        ]
    )
    trip_snapshot = copy.deepcopy(trip)
    station_snapshot = copy.deepcopy(station)

    res1 = evaluate_connection(trip, station)
    res2 = evaluate_connection(trip, station)

    assert trip == trip_snapshot
    assert station == station_snapshot
    assert res1 == res2
    assert json.loads(json.dumps(res1)) == res1
