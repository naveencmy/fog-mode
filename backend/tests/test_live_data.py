from __future__ import annotations

import json
import os
from pathlib import Path
import sys
from unittest.mock import MagicMock
from urllib.error import URLError

import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine import handler, live_data, secrets_client  # noqa: E402


def _mock_secrets(monkeypatch: pytest.MonkeyPatch, **overrides: any) -> dict[str, any]:
    secrets_client.clear_cache()
    payload: dict[str, any] = {
        "RAIL_API_KEY": "",
        "RAIL_API_URL": "",
        "USE_LIVE_RAIL_API": False,
        "OPEN_METEO_API_KEY": "",
        "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        "ENABLE_LIVE_WEATHER": True,
        "LOCALSTACK_ENDPOINT": "",
        "LOCALSTACK_AUTH_TOKEN": "",
    }
    payload.update(overrides)
    monkeypatch.setattr(live_data, "get_secrets", lambda *args, **kwargs: dict(payload))
    monkeypatch.setattr(handler, "get_secrets", lambda *args, **kwargs: dict(payload))
    monkeypatch.setattr(secrets_client, "get_secrets", lambda *args, **kwargs: dict(payload))
    return payload


class _FakeHttpResponse:
    def __init__(self, payload: dict | str, status: int = 200) -> None:
        self._bytes = (
            payload.encode("utf-8")
            if isinstance(payload, str)
            else json.dumps(payload).encode("utf-8")
        )
        self.status = status

    def read(self) -> bytes:
        return self._bytes

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, exc_type, exc, tb) -> None:
        return None


def _base_trip(**overrides):
    trip = {
        "tripId": "TRIP-LIVE-1",
        "train1No": "12301",
        "train2No": "12423",
        "stationCode": "CNB",
        "fromPlatform": 1,
        "toPlatform": 4,
        "estimatedArrival": "02:10",
        "scheduledDeparture": "02:46",
        "mobility": "luggage",
        "recentSpeedsKmh": [62, 58, 55],
        "inFogCorridor": False,
        "currentHourIst": 2,
    }
    trip.update(overrides)
    return trip


def _base_station(**overrides):
    station = {
        "stationCode": "CNB",
        "lat": 26.4539,
        "lon": 80.3510,
        "transferMatrix": {"1-4": 6},
        "fallbacks": [
            {"trainNo": "12452", "name": "Shram Shakti Exp", "departure": "04:30", "platform": 4}
        ],
    }
    station.update(overrides)
    return station


def test_open_meteo_fog_weather_code_45_and_low_visibility(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(monkeypatch)
    payload = {
        "current": {
            "temperature_2m": 8.4,
            "relative_humidity_2m": 96,
            "weather_code": 45,
        },
        "hourly": {
            "time": ["2026-12-17T02:00"],
            "visibility": [420],
        },
    }
    urlopen_mock = MagicMock(return_value=_FakeHttpResponse(payload))
    monkeypatch.setattr(live_data, "urlopen", urlopen_mock)

    res = live_data.fetch_live_fog_status(26.4539, 80.3510, timeout_secs=8.0)
    assert urlopen_mock.call_args.kwargs["timeout"] == 3.0

    assert res["available"] is True
    assert res["source"] == "open-meteo"
    assert res["inFogCorridor"] is True
    assert res["visibilityMeters"] == 420
    assert res["temperatureC"] == 8.4
    assert res["humidityPct"] == 96
    assert res["weatherCode"] == 45


def test_open_meteo_clear_weather_sets_in_fog_corridor_false(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(monkeypatch)
    payload = {
        "current": {
            "temperature_2m": 18.0,
            "relative_humidity_2m": 55,
            "weather_code": 0,
        },
        "hourly": {
            "time": ["2026-12-17T14:00"],
            "visibility": [10000],
        },
    }
    monkeypatch.setattr(live_data, "urlopen", MagicMock(return_value=_FakeHttpResponse(payload)))

    res = live_data.fetch_live_fog_status(26.4539, 80.3510)

    assert res["available"] is True
    assert res["source"] == "open-meteo"
    assert res["inFogCorridor"] is False
    assert res["visibilityMeters"] == 10000
    assert res["weatherCode"] == 0


def test_open_meteo_uses_secret_endpoint_and_optional_api_key(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(
        monkeypatch,
        EXTERNAL_WEATHER_ENDPOINT="https://weather.example.internal/v1/forecast",
        OPEN_METEO_API_KEY="test-meteo-param",
    )
    payload = {
        "current": {
            "temperature_2m": 15.0,
            "relative_humidity_2m": 70,
            "weather_code": 0,
        },
        "hourly": {"time": ["2026-12-17T14:00"], "visibility": [8000]},
    }
    urlopen_mock = MagicMock(return_value=_FakeHttpResponse(payload))
    monkeypatch.setattr(live_data, "urlopen", urlopen_mock)

    res = live_data.fetch_live_fog_status(26.4539, 80.3510)
    assert res["available"] is True
    called_url = urlopen_mock.call_args.args[0].full_url
    assert called_url.startswith("https://weather.example.internal/v1/forecast?")
    assert "apikey=test-meteo-param" in called_url


def test_open_meteo_timeout_or_network_error_falls_back_gracefully(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(monkeypatch)
    monkeypatch.setattr(live_data, "urlopen", MagicMock(side_effect=URLError("timed out")))

    res = live_data.fetch_live_fog_status(28.6429, 77.2191)

    assert res["available"] is False
    assert res["source"] == "fallback-cache"
    assert res["inFogCorridor"] is None
    assert "error" in res


def test_malformed_weather_falls_back_to_input_values_with_error_metadata(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(monkeypatch, ENABLE_LIVE_WEATHER=True, USE_LIVE_RAIL_API=False)
    malformed = {
        "current": {
            "temperature_2m": "cold",
            "relative_humidity_2m": 96,
            "weather_code": 45,
        },
        "hourly": {"time": ["2026-12-17T02:00"], "visibility": [420]},
    }
    monkeypatch.setattr(
        live_data, "urlopen", MagicMock(return_value=_FakeHttpResponse(malformed))
    )

    original = _base_trip(inFogCorridor=False)
    enriched, telemetry = live_data.enrich_trip_with_live_data(original, _base_station())

    assert enriched["inFogCorridor"] is False
    assert enriched["recentSpeedsKmh"] == original["recentSpeedsKmh"]
    assert telemetry["weatherAvailable"] is False
    assert telemetry["weatherSource"] == "fallback-cache"
    assert "temperature_2m" in telemetry["weatherError"]
    assert telemetry["secretsLoaded"] is True


def test_enable_live_weather_false_skips_network_call(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(monkeypatch, ENABLE_LIVE_WEATHER=False, USE_LIVE_RAIL_API=False)
    urlopen_mock = MagicMock(side_effect=AssertionError("Network should not be called"))
    monkeypatch.setattr(live_data, "urlopen", urlopen_mock)

    enriched, telemetry = live_data.enrich_trip_with_live_data(_base_trip(), _base_station())

    urlopen_mock.assert_not_called()
    assert enriched["inFogCorridor"] is False
    assert telemetry["weatherSource"] == "disabled"
    assert telemetry["railSource"] == "simulated-or-stored"
    assert telemetry["secretsLoaded"] is True


def test_live_rail_api_disabled_and_enabled_behavior(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(monkeypatch, USE_LIVE_RAIL_API=False)
    urlopen_mock = MagicMock(side_effect=AssertionError("Rail API should not be called"))
    monkeypatch.setattr(live_data, "urlopen", urlopen_mock)

    disabled_res = live_data.fetch_live_train_status("12301")
    assert disabled_res == {"available": False, "source": "simulated-or-stored"}
    urlopen_mock.assert_not_called()

    _mock_secrets(
        monkeypatch,
        USE_LIVE_RAIL_API=True,
        RAIL_API_URL="https://rail.example.com/status",
        RAIL_API_KEY="test-rail-placeholder",
    )
    rail_payload = {
        "estimatedArrival": "02:22",
        "recentSpeedsKmh": [30, 26, 22],
        "fromPlatform": 3,
    }
    monkeypatch.setattr(live_data, "urlopen", MagicMock(return_value=_FakeHttpResponse(rail_payload)))

    enabled_res = live_data.fetch_live_train_status("12301")
    assert enabled_res["available"] is True
    assert enabled_res["source"] == "live-rail-api"
    assert enabled_res["estimatedArrival"] == "02:22"
    assert enabled_res["recentSpeedsKmh"] == [30, 26, 22]
    assert enabled_res["fromPlatform"] == 3

    monkeypatch.setattr(live_data, "urlopen", MagicMock(side_effect=TimeoutError("rail timeout")))
    error_res = live_data.fetch_live_train_status("12301")
    assert error_res["available"] is False
    assert error_res["source"] == "fallback-cache"
    assert "error" in error_res


def test_malformed_live_rail_data_falls_back_to_stored_values(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(
        monkeypatch,
        ENABLE_LIVE_WEATHER=False,
        USE_LIVE_RAIL_API=True,
        RAIL_API_URL="https://rail.example.com/status",
        RAIL_API_KEY="test-rail-placeholder",
    )
    malformed = {"estimatedArrival": "not-a-time", "recentSpeedsKmh": "fast"}
    monkeypatch.setattr(
        live_data, "urlopen", MagicMock(return_value=_FakeHttpResponse(malformed))
    )
    original = _base_trip()

    enriched, telemetry = live_data.enrich_trip_with_live_data(original, _base_station())

    assert enriched["estimatedArrival"] == original["estimatedArrival"]
    assert enriched["recentSpeedsKmh"] == original["recentSpeedsKmh"]
    assert telemetry["railAvailable"] is False
    assert telemetry["railSource"] == "fallback-cache"
    assert "estimatedArrival" in telemetry["railError"]


def test_missing_or_invalid_secret_configs_fail_loudly(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(monkeypatch, EXTERNAL_WEATHER_ENDPOINT="")
    with pytest.raises(live_data.SecretsManagerError, match="EXTERNAL_WEATHER_ENDPOINT"):
        live_data.fetch_live_fog_status(26.4539, 80.3510)

    _mock_secrets(monkeypatch, EXTERNAL_WEATHER_ENDPOINT="ftp://invalid.example")
    with pytest.raises(live_data.SecretsManagerError, match="EXTERNAL_WEATHER_ENDPOINT"):
        live_data.enrich_trip_with_live_data(_base_trip(), _base_station())

    _mock_secrets(
        monkeypatch,
        ENABLE_LIVE_WEATHER=False,
        USE_LIVE_RAIL_API=True,
        RAIL_API_URL="",
        RAIL_API_KEY="",
    )
    with pytest.raises(live_data.SecretsManagerError, match="RAIL_API_URL"):
        live_data.fetch_live_train_status("12301")


def test_explicit_overrides_take_priority_over_live_weather_and_rail(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(
        monkeypatch,
        ENABLE_LIVE_WEATHER=True,
        USE_LIVE_RAIL_API=True,
        RAIL_API_URL="https://rail.example.com/status",
        RAIL_API_KEY="test-rail-placeholder",
    )

    urlopen_mock = MagicMock(
        return_value=_FakeHttpResponse(
            {
                "current": {"temperature_2m": 5.0, "relative_humidity_2m": 99, "weather_code": 48},
                "hourly": {"time": ["2026-12-17T02:00"], "visibility": [150]},
                "estimatedArrival": "03:00",
                "recentSpeedsKmh": [10, 10, 10],
                "fromPlatform": 9,
            }
        )
    )
    monkeypatch.setattr(live_data, "urlopen", urlopen_mock)

    trip = _base_trip(inFogCorridor=False, recentSpeedsKmh=[62, 58, 55], estimatedArrival="02:10", fromPlatform=1)
    enriched, telemetry = live_data.enrich_trip_with_live_data(
        trip,
        _base_station(),
        explicit_overrides={"inFogCorridor", "recentSpeedsKmh", "estimatedArrival", "fromPlatform"},
    )

    urlopen_mock.assert_not_called()
    assert enriched["inFogCorridor"] is False
    assert enriched["recentSpeedsKmh"] == [62, 58, 55]
    assert enriched["estimatedArrival"] == "02:10"
    assert enriched["fromPlatform"] == 1
    assert telemetry["weatherSource"] == "explicit-override"
    assert telemetry["railSource"] == "explicit-override"
    assert telemetry["secretsLoaded"] is True


def test_handler_includes_telemetry_and_respects_explicit_overrides(monkeypatch: pytest.MonkeyPatch) -> None:
    _mock_secrets(monkeypatch, ENABLE_LIVE_WEATHER=False, USE_LIVE_RAIL_API=False)
    monkeypatch.setenv("SECRET_NAME", "fog-mode/test/credentials")

    trips_table = MagicMock()
    trips_table.get_item.return_value = {"Item": _base_trip()}
    stations_table = MagicMock()
    stations_table.get_item.return_value = {"Item": _base_station()}
    ddb = MagicMock()
    ddb.Table.side_effect = lambda name: trips_table if name == "TripsTable" else stations_table
    sns = MagicMock()
    monkeypatch.setattr(handler, "create_clients", lambda *args, **kwargs: (ddb, sns))

    event = {
        "httpMethod": "POST",
        "path": "/evaluate-trip",
        "body": json.dumps(
            {
                "tripId": "TRIP-LIVE-1",
                "inFogCorridor": True,
                "recentSpeedsKmh": [25, 22, 18],
                "isSimulated": True,
            }
        ),
    }
    resp = handler.lambda_handler(event, None)
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert "telemetry" in body
    assert body["telemetry"]["weatherSource"] == "explicit-override"
    assert body["telemetry"]["inFogCorridor"] is True
    assert body["telemetry"]["secretsLoaded"] is True
    assert body["fogVelocityPenaltyMins"] > 0


def test_normal_evaluation_refreshes_stored_weather_and_rail_values(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(monkeypatch)
    monkeypatch.setenv("SECRET_NAME", "fog-mode/test/credentials")

    trips_table = MagicMock()
    trips_table.get_item.return_value = {"Item": _base_trip()}
    stations_table = MagicMock()
    stations_table.get_item.return_value = {"Item": _base_station()}
    ddb = MagicMock()
    ddb.Table.side_effect = lambda name: trips_table if name == "TripsTable" else stations_table
    monkeypatch.setattr(handler, "create_clients", lambda *args, **kwargs: (ddb, MagicMock()))

    observed_overrides: set[str] = set()

    def enrich(trip, station, explicit_overrides, secrets=None, **_kwargs):
        observed_overrides.update(explicit_overrides)
        trip["inFogCorridor"] = True
        trip["recentSpeedsKmh"] = [20, 22, 24]
        return trip, {
            "weatherAvailable": True,
            "weatherSource": "open-meteo",
            "weatherError": None,
            "railAvailable": True,
            "railSource": "live-rail-api",
            "railError": None,
            "inFogCorridor": True,
        }

    monkeypatch.setattr(handler, "enrich_trip_with_live_data", enrich)
    event = {
        "httpMethod": "POST",
        "path": "/evaluate-trip",
        "body": json.dumps(
            {
                "tripId": "TRIP-LIVE-1",
                "inFogCorridor": False,
                "recentSpeedsKmh": [62, 58, 55],
                "estimatedArrival": "02:10",
                "fromPlatform": 1,
            }
        ),
    }

    response = handler.lambda_handler(event, None)

    assert response["statusCode"] == 200
    assert not observed_overrides.intersection(
        {"inFogCorridor", "recentSpeedsKmh", "estimatedArrival", "fromPlatform"}
    )
    body = json.loads(response["body"])
    assert body["telemetry"]["weatherSource"] == "open-meteo"
    assert body["telemetry"]["secretsLoaded"] is True


@pytest.mark.skipif(
    os.environ.get("RUN_LOCALSTACK_TESTS") != "1",
    reason="Set RUN_LOCALSTACK_TESTS=1 to run live Open-Meteo telemetry test",
)
def test_live_open_meteo_real_weather_for_ndls_and_cnb() -> None:
    secrets_client.clear_cache()

    ndls = live_data.fetch_live_fog_status(28.6429, 77.2191, timeout_secs=5.0)
    assert ndls["available"] is True
    assert ndls["source"] == "open-meteo"
    assert isinstance(ndls["inFogCorridor"], bool)
    assert isinstance(ndls["weatherCode"], int)
    assert isinstance(ndls["temperatureC"], (int, float))

    enriched, telemetry = live_data.enrich_trip_with_live_data(
        _base_trip(),
        _base_station(lat=26.4539, lon=80.3510),
    )
    assert telemetry["weatherSource"] == "open-meteo"
    assert telemetry["railSource"] == "simulated-or-stored"
    assert telemetry["secretsLoaded"] is True
    assert isinstance(enriched["inFogCorridor"], bool)


def test_rapidapi_headers_and_response_normalization_with_derived_speeds(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(
        monkeypatch,
        USE_LIVE_RAIL_API=True,
        RAIL_API_URL="https://irctc1.p.rapidapi.com/api/v1/liveTrainStatus",
        RAIL_API_KEY="rapidapi-secret-key",
    )
    captured_headers: dict[str, str] = {}

    def fake_urlopen(req, timeout=3.0):
        captured_headers.update({k.lower(): v for k, v in req.header_items()})
        body = json.dumps(
            {
                "data": {
                    "eta": "02:35",
                    "platform": "4",
                    "current_station_name": "CNB",
                    "delay": 22,
                }
            }
        ).encode("utf-8")

        class _Resp:
            status = 200

            def read(self):
                return body

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

        return _Resp()

    monkeypatch.setattr(live_data, "urlopen", fake_urlopen)
    result = live_data.fetch_live_train_status("12301")

    assert captured_headers["x-rapidapi-key"] == "rapidapi-secret-key"
    assert captured_headers["x-rapidapi-host"] == "irctc1.p.rapidapi.com"
    assert result["available"] is True
    assert result["estimatedArrival"] == "02:35"
    assert result["fromPlatform"] == 4
    assert result["currentStation"] == "CNB"
    assert result["delayMins"] == 22
    assert len(result["recentSpeedsKmh"]) == 3
    assert all(isinstance(s, int) and s > 0 for s in result["recentSpeedsKmh"])


def test_handler_get_live_train_returns_rail_and_weather(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys
    from pathlib import Path

    engine_dir = str(Path(__file__).resolve().parents[1] / "lambdas" / "risk_engine")
    if engine_dir not in sys.path:
        sys.path.insert(0, engine_dir)
    import handler as risk_handler

    monkeypatch.setattr(
        risk_handler,
        "get_secrets",
        lambda *_a, **_kw: {
            "USE_LIVE_RAIL_API": True,
            "RAIL_API_URL": "https://irctc1.p.rapidapi.com/api/v1/liveTrainStatus",
            "RAIL_API_KEY": "rapidapi-secret-key",
            "ENABLE_LIVE_WEATHER": True,
            "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        },
    )
    monkeypatch.setattr(
        risk_handler,
        "fetch_live_train_status",
        lambda train_no, **_kw: {
            "available": True,
            "source": "live-rail-api",
            "currentStation": "CNB",
            "estimatedArrival": "02:20",
            "recentSpeedsKmh": [50, 46, 42],
        },
    )
    monkeypatch.setattr(
        risk_handler,
        "fetch_live_fog_status",
        lambda lat, lon, **_kw: {
            "available": True,
            "source": "open-meteo",
            "inFogCorridor": True,
            "visibilityMeters": 400,
        },
    )

    class _FakeTable:
        def scan(self):
            return {"Items": [{"stationCode": "CNB", "name": "Kanpur Central", "lat": 26.4539, "lon": 80.3510}]}

    class _FakeDynamo:
        def Table(self, _name):
            return _FakeTable()

    monkeypatch.setattr(risk_handler, "create_clients", lambda *_a, **_kw: (_FakeDynamo(), None))

    resp = risk_handler.lambda_handler(
        {
            "rawPath": "/live-train",
            "requestContext": {"http": {"method": "GET", "path": "/live-train"}},
            "queryStringParameters": {"trainNo": "12301"},
        },
        None,
    )
    assert resp["statusCode"] == 200
    body = json.loads(resp["body"])
    assert body["trainNo"] == "12301"
    assert body["rail"]["currentStation"] == "CNB"
    assert body["weather"]["inFogCorridor"] is True


def test_resolve_train_position_live_interpolated_and_station_fallback() -> None:
    station_data = {"stationCode": "MAS", "lat": 13.0827, "lon": 80.2750}
    stations_by_code = {
        "MAS": station_data,
        "CNB": {"stationCode": "CNB", "lat": 26.4539, "lon": 80.3510},
        "NDLS": {"stationCode": "NDLS", "lat": 28.6429, "lon": 77.2191},
    }
    trip = {"stationCode": "MAS", "userLocation": {"lat": 99.0, "lon": 99.0}}

    pos_live = live_data.resolve_train_position(
        trip,
        station_data,
        {"lat": 12.9716, "lon": 79.1585, "currentStation": "KPD"},
        stations_by_code,
    )
    assert pos_live["source"] == "live-rail-api"
    assert pos_live["lat"] == 12.9716
    assert pos_live["lon"] == 79.1585

    pos_interp = live_data.resolve_train_position(
        {"stationCode": "CNB"},
        stations_by_code["CNB"],
        {"lastPassedStation": "NDLS", "currentStation": "AGC"},
        stations_by_code,
    )
    assert pos_interp["source"] == "corridor-interpolated"
    assert pos_interp["lat"] == round((28.6429 + 26.4539) / 2.0, 4)

    pos_fallback = live_data.resolve_train_position(
        trip,
        station_data,
        {"available": False},
        stations_by_code,
    )
    assert pos_fallback["source"] == "station-fallback"
    assert pos_fallback["lat"] == 13.0827
    assert pos_fallback["lon"] == 80.2750


def test_enrich_trip_derives_speeds_and_ignores_user_location(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(monkeypatch, ENABLE_LIVE_WEATHER=False, USE_LIVE_RAIL_API=False)
    trip = {
        "tripId": "CUSTOM-12672",
        "train1No": "12672",
        "train2No": "12269",
        "stationCode": "MAS",
        "fromPlatform": 1,
        "toPlatform": 4,
        "estimatedArrival": "06:25",
        "scheduledDeparture": "06:35",
        "mobility": "luggage",
        "inFogCorridor": False,
        "currentHourIst": 6,
        "userLocation": {"lat": 0.0, "lon": 0.0},
    }
    enriched, telemetry = live_data.enrich_trip_with_live_data(
        trip,
        {"stationCode": "MAS", "lat": 13.0827, "lon": 80.2750},
    )
    assert "userLocation" not in enriched
    assert len(enriched["recentSpeedsKmh"]) == 3
    assert telemetry["speedSource"] == "derived-from-rail"
    assert telemetry["trainLocation"]["lat"] == 13.0827
    assert telemetry["trainLocation"]["source"] == "station-fallback"


def test_handler_resolve_journey_matched_and_error_codes(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import sys
    from pathlib import Path

    engine_dir = str(Path(__file__).resolve().parents[1] / "lambdas" / "risk_engine")
    if engine_dir not in sys.path:
        sys.path.insert(0, engine_dir)
    import handler as risk_handler

    class _FakeTable:
        def scan(self):
            return {
                "Items": [
                    {
                        "stationCode": "MAS",
                        "stationName": "MGR Chennai Central",
                        "lat": 13.0827,
                        "lon": 80.2750,
                    }
                ]
            }

    class _FakeDynamo:
        def Table(self, _name):
            return _FakeTable()

    monkeypatch.setattr(risk_handler, "create_clients", lambda *_a, **_kw: (_FakeDynamo(), None))

    # 1. RAIL_API_UNAVAILABLE when USE_LIVE_RAIL_API is false
    monkeypatch.setattr(
        risk_handler,
        "get_secrets",
        lambda *_a, **_kw: {
            "USE_LIVE_RAIL_API": False,
            "ENABLE_LIVE_WEATHER": False,
        },
    )
    resp_unavail = risk_handler.lambda_handler(
        {
            "rawPath": "/resolve-journey",
            "requestContext": {"http": {"method": "POST", "path": "/resolve-journey"}},
            "body": json.dumps(
                {
                    "train1Query": "12672",
                    "train2Query": "12269",
                    "journeyDate": "2026-12-18",
                    "mobility": "luggage",
                }
            ),
        },
        None,
    )
    assert resp_unavail["statusCode"] == 503
    assert json.loads(resp_unavail["body"])["errorCode"] == "RAIL_API_UNAVAILABLE"

    # 2. Matched common interchange station + Open-Meteo weather
    monkeypatch.setattr(
        risk_handler,
        "get_secrets",
        lambda *_a, **_kw: {
            "USE_LIVE_RAIL_API": True,
            "RAIL_API_URL": "https://irctc1.p.rapidapi.com/api/v1/liveTrainStatus",
            "RAIL_API_KEY": "test-key",
            "ENABLE_LIVE_WEATHER": True,
            "EXTERNAL_WEATHER_ENDPOINT": "https://api.open-meteo.com/v1/forecast",
        },
    )
    import live_data as ld

    def fake_rail(train_no, **_kw):
        if train_no == "12672":
            return {
                "available": True,
                "source": "live-rail-api",
                "routeStations": [
                    {"stationCode": "ED", "stationName": "Erode", "arrival": "01:00", "platform": 1},
                    {"stationCode": "MAS", "stationName": "Chennai Central", "arrival": "06:25", "platform": 2},
                ],
                "delayMins": 15,
            }
        if train_no == "12269":
            return {
                "available": True,
                "source": "live-rail-api",
                "routeStations": [
                    {"stationCode": "MAS", "stationName": "Chennai Central", "departure": "06:35", "platform": 5},
                    {"stationCode": "NZM", "stationName": "Hazrat Nizamuddin", "arrival": "10:15", "platform": 3},
                ],
            }
        return {"available": False, "source": "fallback-cache", "errorCode": "TRAIN_NOT_FOUND"}

    monkeypatch.setattr(ld, "fetch_live_train_status", fake_rail)
    monkeypatch.setattr(
        ld,
        "fetch_live_fog_status",
        lambda lat, lon, **_kw: {
            "available": True,
            "source": "open-meteo",
            "inFogCorridor": False,
            "visibilityMeters": 3200,
            "temperatureC": 27.5,
        },
    )

    resp_ok = risk_handler.lambda_handler(
        {
            "rawPath": "/resolve-journey",
            "requestContext": {"http": {"method": "POST", "path": "/resolve-journey"}},
            "body": json.dumps(
                {
                    "train1Query": "12672",
                    "train2Query": "12269",
                    "journeyDate": "2026-12-18",
                    "mobility": "luggage",
                }
            ),
        },
        None,
    )
    assert resp_ok["statusCode"] == 200
    body_ok = json.loads(resp_ok["body"])
    assert body_ok["stationCode"] == "MAS"
    assert body_ok["estimatedArrival"] == "06:25"
    assert body_ok["scheduledDeparture"] == "06:35"
    assert body_ok["fromPlatform"] == 2
    assert body_ok["toPlatform"] == 5
    assert body_ok["visibilityMeters"] == 3200
    assert "MGR Chennai Central (MAS)" in body_ok["assistantMessage"]

    # 3. TRAIN_NOT_FOUND
    resp_missing = risk_handler.lambda_handler(
        {
            "rawPath": "/resolve-journey",
            "requestContext": {"http": {"method": "POST", "path": "/resolve-journey"}},
            "body": json.dumps(
                {
                    "train1Query": "99999",
                    "train2Query": "12269",
                    "journeyDate": "2026-12-18",
                    "mobility": "standard",
                }
            ),
        },
        None,
    )
    assert resp_missing["statusCode"] == 404
    assert json.loads(resp_missing["body"])["errorCode"] == "TRAIN_NOT_FOUND"

    # 4. NO_COMMON_STATION
    monkeypatch.setattr(
        ld,
        "fetch_live_train_status",
        lambda train_no, **_kw: {
            "available": True,
            "source": "live-rail-api",
            "routeStations": [
                {"stationCode": "NDLS" if train_no == "12002" else "HWH", "arrival": "08:00", "departure": "08:15"}
            ],
        },
    )
    resp_no_common = risk_handler.lambda_handler(
        {
            "rawPath": "/resolve-journey",
            "requestContext": {"http": {"method": "POST", "path": "/resolve-journey"}},
            "body": json.dumps(
                {
                    "train1Query": "12002",
                    "train2Query": "12301",
                    "journeyDate": "2026-12-18",
                    "mobility": "standard",
                }
            ),
        },
        None,
    )
    assert resp_no_common["statusCode"] == 422
    assert json.loads(resp_no_common["body"])["errorCode"] == "NO_COMMON_STATION"


def test_resolve_journey_cross_terminal_and_day_offset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _mock_secrets(
        monkeypatch,
        USE_LIVE_RAIL_API=True,
        RAIL_API_URL="https://api.irctc.dev/api/v1",
        RAIL_API_KEY="test-key",
        ENABLE_LIVE_WEATHER=False,
    )

    def fake_rail(train_no, **_kw):
        if train_no == "16160":
            return {
                "available": True,
                "source": "live-rail-api",
                "trainName": "MAQ MS EXPRESS",
                "runningDays": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
                "routeStations": [
                    {
                        "stationCode": "MS",
                        "stationName": "CHENNAI EGMORE",
                        "arrival": "03:35",
                        "departure": None,
                        "platform": 4,
                        "dayOffset": 1,
                        "lat": 13.0784,
                        "lon": 80.2610,
                    }
                ],
            }
        if train_no == "16031":
            return {
                "available": True,
                "source": "live-rail-api",
                "trainName": "ANDAMAN EXPRESS",
                "runningDays": ["Wed", "Thu", "Sun"],
                "routeStations": [
                    {
                        "stationCode": "MAS",
                        "stationName": "MGR CHENNAI CENTRAL",
                        "arrival": None,
                        "departure": "05:10",
                        "platform": 6,
                        "dayOffset": 0,
                        "lat": 13.0827,
                        "lon": 80.2750,
                    }
                ],
            }
        return {"available": False, "errorCode": "TRAIN_NOT_FOUND"}

    monkeypatch.setattr(live_data, "fetch_live_train_status", fake_rail)

    # Sat 2026-12-19 boarding + dayOffset=1 -> Sun 2026-12-20 transfer matches 16031's Sun schedule
    resolved = live_data.resolve_journey_live(
        "16160",
        "16031",
        "2026-12-19",
        "luggage",
        {"MAS": {"stationCode": "MAS", "stationName": "MGR Chennai Central", "lat": 13.0827, "lon": 80.2750}},
    )
    assert resolved["transferType"] == "cross-terminal"
    assert resolved["fromStationCode"] == "MS"
    assert resolved["toStationCode"] == "MAS"
    assert resolved["stationCode"] == "MAS"
    assert resolved["estimatedArrival"] == "03:35"
    assert resolved["scheduledDeparture"] == "05:10"
    assert resolved["transferDate"] == "2026-12-20"
    assert resolved["transferDistanceKm"] < 3.0
    assert resolved["estimatedTransferMins"] >= 12
    assert "cross-terminal transfer:" in resolved["assistantMessage"]

    # Fri 2026-12-18 boarding + dayOffset=1 -> Sat 2026-12-19 transfer does NOT match Wed/Thu/Sun
    with pytest.raises(live_data.ResolveJourneyError) as exc_info:
        live_data.resolve_journey_live(
            "16160",
            "16031",
            "2026-12-18",
            "luggage",
            {"MAS": {"stationCode": "MAS", "stationName": "MGR Chennai Central", "lat": 13.0827, "lon": 80.2750}},
        )
    assert exc_info.value.status_code == 422
    assert exc_info.value.error_code == "TRAIN_NOT_RUNNING_ON_DATE"
    assert "Sat, Dec 19" in exc_info.value.message
    assert "Sun, Dec 20" in exc_info.value.message



