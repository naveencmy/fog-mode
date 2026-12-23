from __future__ import annotations

import json
from pathlib import Path
import re
import sys
import tomllib
from typing import Any

import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from lambdas.risk_engine import handler  # noqa: E402

TEMPLATE_PATH = ROOT_DIR / "template.yaml"
SAMCONFIG_PATH = ROOT_DIR / "samconfig.toml"

_CFN_TAGS = {
    "Ref": "Ref",
    "Condition": "Condition",
    "GetAtt": "Fn::GetAtt",
    "Sub": "Fn::Sub",
    "Join": "Fn::Join",
    "Select": "Fn::Select",
    "Split": "Fn::Split",
    "If": "Fn::If",
    "Equals": "Fn::Equals",
    "Not": "Fn::Not",
    "And": "Fn::And",
    "Or": "Fn::Or",
    "FindInMap": "Fn::FindInMap",
    "ImportValue": "Fn::ImportValue",
    "Base64": "Fn::Base64",
    "Cidr": "Fn::Cidr",
    "GetAZs": "Fn::GetAZs",
    "Transform": "Fn::Transform",
}


class CfnYamlError(ValueError):
    """Raised when template.yaml cannot be parsed as CloudFormation YAML."""


def _normalize_intrinsic(node: Any) -> Any:
    """Normalize CloudFormation intrinsic forms (e.g. GetAtt dot vs list) recursively."""
    if isinstance(node, list):
        return [_normalize_intrinsic(item) for item in node]
    if isinstance(node, dict):
        out = {k: _normalize_intrinsic(v) for k, v in node.items()}
        if list(out.keys()) == ["Fn::GetAtt"] and isinstance(out["Fn::GetAtt"], str):
            parts = out["Fn::GetAtt"].split(".", 1)
            if len(parts) == 2:
                out["Fn::GetAtt"] = parts
        return out
    return node


def _strip_yaml_comment(line: str) -> str:
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(line):
        if in_double:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
        elif in_single:
            if ch == "'":
                in_single = False
        else:
            if ch == "'":
                in_single = True
            elif ch == '"':
                in_double = True
            elif ch == "#" and (idx == 0 or line[idx - 1].isspace()):
                return line[:idx].rstrip()
    return line.rstrip()


def _split_flow_items(inner: str) -> list[str]:
    items: list[str] = []
    buf: list[str] = []
    depth = 0
    in_single = False
    in_double = False
    escaped = False
    for ch in inner:
        if in_double:
            buf.append(ch)
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
            continue
        if in_single:
            buf.append(ch)
            if ch == "'":
                in_single = False
            continue
        if ch == "'":
            in_single = True
            buf.append(ch)
        elif ch == '"':
            in_double = True
            buf.append(ch)
        elif ch in ("[", "{"):
            depth += 1
            buf.append(ch)
        elif ch in ("]", "}"):
            depth -= 1
            if depth < 0:
                raise CfnYamlError(f"Unbalanced closing bracket in flow value: {inner!r}")
            buf.append(ch)
        elif ch == "," and depth == 0:
            items.append("".join(buf).strip())
            buf = []
        else:
            buf.append(ch)
    if depth != 0 or in_single or in_double:
        raise CfnYamlError(f"Unterminated flow collection or quote: {inner!r}")
    tail = "".join(buf).strip()
    if tail:
        items.append(tail)
    return items


def _find_key_colon(text: str) -> int:
    in_single = False
    in_double = False
    escaped = False
    depth = 0
    for idx, ch in enumerate(text):
        if in_double:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_double = False
            continue
        if in_single:
            if ch == "'":
                in_single = False
            continue
        if ch == "'":
            in_single = True
        elif ch == '"':
            in_double = True
        elif ch in ("[", "{"):
            depth += 1
        elif ch in ("]", "}"):
            depth -= 1
        elif ch == ":" and depth == 0:
            if idx + 1 == len(text) or text[idx + 1].isspace():
                return idx
    return -1


def _parse_scalar_or_flow(raw: str) -> Any:
    text = raw.strip()
    if not text:
        return ""

    if text.startswith("!"):
        match = re.match(r"^!([A-Za-z0-9_]+)(?:\s+(.*))?$", text, re.DOTALL)
        if not match:
            raise CfnYamlError(f"Invalid YAML tag expression: {text!r}")
        tag_name, arg = match.group(1), (match.group(2) or "").strip()
        cfn_key = _CFN_TAGS.get(tag_name)
        if cfn_key is None:
            raise CfnYamlError(f"Unsupported CloudFormation tag !{tag_name}")
        parsed_arg = _parse_scalar_or_flow(arg) if arg else ""
        if cfn_key == "Fn::GetAtt" and isinstance(parsed_arg, str) and "." in parsed_arg:
            parsed_arg = parsed_arg.split(".", 1)
        return {cfn_key: parsed_arg}

    if text.startswith("["):
        if not text.endswith("]"):
            raise CfnYamlError(f"Unterminated flow sequence: {text!r}")
        inner = text[1:-1].strip()
        if not inner:
            return []
        return [_parse_scalar_or_flow(item) for item in _split_flow_items(inner)]

    if text.startswith("{"):
        if not text.endswith("}"):
            raise CfnYamlError(f"Unterminated flow mapping: {text!r}")
        inner = text[1:-1].strip()
        if not inner:
            return {}
        mapping: dict[str, Any] = {}
        for item in _split_flow_items(inner):
            colon_idx = _find_key_colon(item)
            if colon_idx < 0:
                raise CfnYamlError(f"Invalid flow mapping entry: {item!r}")
            k = _parse_scalar_or_flow(item[:colon_idx])
            v = _parse_scalar_or_flow(item[colon_idx + 1 :])
            mapping[str(k)] = v
        return mapping

    if text[0] == "'":
        if len(text) < 2 or text[-1] != "'":
            raise CfnYamlError(f"Unterminated single-quoted YAML string: {text!r}")
        return text[1:-1].replace("''", "'")

    if text[0] == '"':
        if len(text) < 2 or text[-1] != '"':
            raise CfnYamlError(f"Unterminated double-quoted YAML string: {text!r}")
        try:
            return json.loads(text)
        except json.JSONDecodeError as exc:
            raise CfnYamlError(f"Invalid double-quoted YAML string {text!r}: {exc}") from exc

    lower = text.lower()
    if lower in ("null", "~"):
        return None
    if lower == "true":
        return True
    if lower == "false":
        return False
    if re.fullmatch(r"[+-]?\d+", text):
        return int(text)
    if re.fullmatch(r"[+-]?(?:\d+\.\d*|\.\d+)", text):
        return float(text)
    return text


def parse_cfn_yaml(text: str) -> Any:
    """Parse a CloudFormation/SAM YAML document using Python stdlib only."""
    lines: list[tuple[int, str]] = []
    for raw_line in text.splitlines():
        cleaned = _strip_yaml_comment(raw_line)
        if not cleaned.strip():
            continue
        stripped = cleaned.lstrip(" ")
        if "\t" in cleaned[: len(cleaned) - len(stripped)]:
            raise CfnYamlError(f"Tabs are not permitted in YAML indentation: {raw_line!r}")
        if stripped in ("---", "..."):
            continue
        indent = len(cleaned) - len(stripped)
        lines.append((indent, stripped))

    if not lines:
        raise CfnYamlError("YAML document is empty")

    def parse_block_scalar(idx: int, min_indent: int, indicator: str) -> tuple[str, int]:
        folded = indicator.startswith(">")
        chomp = indicator[1:] if len(indicator) > 1 else ""
        buf: list[str] = []
        base_indent: int | None = None
        while idx < len(lines):
            cur_indent, cur_text = lines[idx]
            if cur_indent < min_indent:
                break
            if base_indent is None:
                base_indent = cur_indent
            if cur_indent < base_indent:
                break
            pad = " " * (cur_indent - base_indent)
            buf.append(pad + cur_text)
            idx += 1
        joined = (" ".join(buf) if folded else "\n".join(buf))
        if chomp != "-" and joined:
            joined += "\n"
        return joined, idx

    def parse_node(idx: int, expected_indent: int) -> tuple[Any, int]:
        indent, content = lines[idx]
        if content == "-" or content.startswith("- "):
            return parse_sequence(idx, indent)
        if _find_key_colon(content) >= 0:
            return parse_mapping(idx, indent)
        return _parse_scalar_or_flow(content), idx + 1

    def parse_sequence(idx: int, seq_indent: int) -> tuple[list[Any], int]:
        items: list[Any] = []
        while idx < len(lines):
            indent, content = lines[idx]
            if indent < seq_indent:
                break
            if indent != seq_indent or not (content == "-" or content.startswith("- ")):
                break

            rest = content[1:].lstrip(" ")
            item_col = indent + (len(content) - len(rest))
            if not rest:
                idx += 1
                if idx >= len(lines) or lines[idx][0] <= seq_indent:
                    items.append(None)
                else:
                    val, idx = parse_node(idx, lines[idx][0])
                    items.append(val)
                continue

            colon_idx = _find_key_colon(rest)
            if colon_idx >= 0 and not rest.startswith(("{", "[", "!", "'", '"')):
                key = str(_parse_scalar_or_flow(rest[:colon_idx]))
                val_part = rest[colon_idx + 1 :].strip()
                item_dict: dict[str, Any] = {}
                if val_part in ("|", "|-", "|+", ">", ">-", ">+"):
                    val, idx = parse_block_scalar(idx + 1, item_col + 1, val_part)
                    item_dict[key] = val
                elif val_part:
                    item_dict[key] = _parse_scalar_or_flow(val_part)
                    idx += 1
                else:
                    idx += 1
                    if idx < len(lines) and lines[idx][0] > item_col:
                        val, idx = parse_node(idx, lines[idx][0])
                        item_dict[key] = val
                    elif idx < len(lines) and lines[idx][0] == item_col and (
                        lines[idx][1] == "-" or lines[idx][1].startswith("- ")
                    ):
                        val, idx = parse_sequence(idx, lines[idx][0])
                        item_dict[key] = val
                    else:
                        item_dict[key] = None

                if idx < len(lines) and lines[idx][0] == item_col and not (
                    lines[idx][1] == "-" or lines[idx][1].startswith("- ")
                ):
                    extra_map, idx = parse_mapping(idx, item_col)
                    item_dict.update(extra_map)
                items.append(item_dict)
                continue

            if rest in ("|", "|-", "|+", ">", ">-", ">+"):
                val, idx = parse_block_scalar(idx + 1, seq_indent + 1, rest)
                items.append(val)
            else:
                items.append(_parse_scalar_or_flow(rest))
                idx += 1
        return items, idx

    def parse_mapping(idx: int, map_indent: int) -> tuple[dict[str, Any], int]:
        mapping: dict[str, Any] = {}
        while idx < len(lines):
            indent, content = lines[idx]
            if indent < map_indent:
                break
            if indent > map_indent:
                raise CfnYamlError(
                    f"Unexpected indentation at line token {content!r} (got {indent}, expected {map_indent})"
                )
            if content == "-" or content.startswith("- "):
                break

            colon_idx = _find_key_colon(content)
            if colon_idx < 0:
                raise CfnYamlError(f"Expected mapping key: value at {content!r}")
            key = str(_parse_scalar_or_flow(content[:colon_idx]))
            val_part = content[colon_idx + 1 :].strip()

            if val_part in ("|", "|-", "|+", ">", ">-", ">+"):
                val, idx = parse_block_scalar(idx + 1, map_indent + 1, val_part)
                mapping[key] = val
            elif val_part:
                mapping[key] = _parse_scalar_or_flow(val_part)
                idx += 1
            else:
                idx += 1
                if idx >= len(lines):
                    mapping[key] = None
                else:
                    next_indent, next_content = lines[idx]
                    if next_indent > map_indent:
                        val, idx = parse_node(idx, next_indent)
                        mapping[key] = val
                    elif next_indent == map_indent and (
                        next_content == "-" or next_content.startswith("- ")
                    ):
                        val, idx = parse_sequence(idx, next_indent)
                        mapping[key] = val
                    else:
                        mapping[key] = None
        return mapping, idx

    doc, next_idx = parse_node(0, lines[0][0])
    if next_idx != len(lines):
        raise CfnYamlError(f"Trailing unparsed YAML content at token {lines[next_idx]!r}")
    return _normalize_intrinsic(doc)


def _load_template() -> dict[str, Any]:
    assert TEMPLATE_PATH.is_file(), f"Missing {TEMPLATE_PATH}"
    raw_text = TEMPLATE_PATH.read_text(encoding="utf-8")
    parsed = parse_cfn_yaml(raw_text)
    assert isinstance(parsed, dict), "template.yaml top-level must be a mapping"

    # Optional PyYAML cross-check when PyYAML is available in the environment.
    try:
        import yaml  # type: ignore[import-not-found]
    except ImportError:
        yaml = None

    if yaml is not None:
        class _CfnLoader(yaml.SafeLoader):
            pass

        for tag_short, cfn_key in _CFN_TAGS.items():
            def _make_ctor(mapped_key: str):
                def _ctor(loader: Any, node: Any) -> dict[str, Any]:
                    if isinstance(node, yaml.ScalarNode):
                        val: Any = loader.construct_scalar(node)
                    elif isinstance(node, yaml.SequenceNode):
                        val = loader.construct_sequence(node)
                    else:
                        val = loader.construct_mapping(node)
                    return {mapped_key: val}
                return _ctor

            _CfnLoader.add_constructor(f"!{tag_short}", _make_ctor(cfn_key))

        pyyaml_doc = _normalize_intrinsic(yaml.load(raw_text, Loader=_CfnLoader))
        assert parsed == pyyaml_doc, "Stdlib CFN YAML parser output diverged from PyYAML"

    return parsed


def _load_samconfig() -> dict[str, Any]:
    assert SAMCONFIG_PATH.is_file(), f"Missing {SAMCONFIG_PATH}"
    with SAMCONFIG_PATH.open("rb") as fh:
        data = tomllib.load(fh)
    assert isinstance(data, dict)
    return data


def _find_http_api_resource(resources: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    http_apis = [
        (logical_id, res)
        for logical_id, res in resources.items()
        if isinstance(res, dict) and res.get("Type") == "AWS::Serverless::HttpApi"
    ]
    assert len(http_apis) == 1, (
        f"Expected exactly one explicit AWS::Serverless::HttpApi resource, found: "
        f"{[lid for lid, _ in http_apis]}"
    )
    return http_apis[0]


def test_template_parses_and_has_required_header_and_no_local_endpoints() -> None:
    raw = TEMPLATE_PATH.read_text(encoding="utf-8")
    for forbidden in ("localhost", "127.0.0.1", "localstack", "4566"):
        assert forbidden not in raw.lower(), f"Production template must not reference {forbidden!r}"

    template = _load_template()
    assert template.get("AWSTemplateFormatVersion") == "2010-09-09"
    assert template.get("Transform") == "AWS::Serverless-2016-10-31"
    assert isinstance(template.get("Resources"), dict) and template["Resources"]
    assert isinstance(template.get("Outputs"), dict) and template["Outputs"]
    parameters = template.get("Parameters", {})
    assert "UseLiveRailApi" not in parameters
    assert "RailApiUrl" not in parameters
    assert "RailApiKey" not in parameters
    assert parameters["SecretName"]["Type"] == "String"
    assert parameters["SecretName"]["Default"] == "fog-mode/prod/credentials"


def test_dynamodb_tables_and_sns_topic_resources() -> None:
    resources = _load_template()["Resources"]

    trips = resources.get("TripsTable")
    assert isinstance(trips, dict)
    assert trips.get("Type") == "AWS::DynamoDB::Table"
    trips_props = trips.get("Properties", {})
    assert trips_props.get("BillingMode") == "PAY_PER_REQUEST"
    assert trips_props.get("KeySchema") == [{"AttributeName": "tripId", "KeyType": "HASH"}]
    assert trips_props.get("AttributeDefinitions") == [
        {"AttributeName": "tripId", "AttributeType": "S"}
    ]

    stations = resources.get("StationsTable")
    assert isinstance(stations, dict)
    assert stations.get("Type") == "AWS::DynamoDB::Table"
    stations_props = stations.get("Properties", {})
    assert stations_props.get("BillingMode") == "PAY_PER_REQUEST"
    assert stations_props.get("KeySchema") == [{"AttributeName": "stationCode", "KeyType": "HASH"}]
    assert stations_props.get("AttributeDefinitions") == [
        {"AttributeName": "stationCode", "AttributeType": "S"}
    ]

    topic = resources.get("FogAlertsTopic")
    assert isinstance(topic, dict)
    assert topic.get("Type") == "AWS::SNS::Topic"


def test_explicit_http_api_cors_matches_lambda_headers() -> None:
    resources = _load_template()["Resources"]
    _, http_api = _find_http_api_resource(resources)
    props = http_api.get("Properties", {})
    cors = props.get("CorsConfiguration", {})
    assert cors.get("AllowOrigins") == ["*"]
    assert set(cors.get("AllowHeaders", [])) == {"Content-Type", "Authorization"}
    assert len(cors.get("AllowHeaders", [])) == 2
    assert set(cors.get("AllowMethods", [])) == {"OPTIONS", "GET", "POST"}
    assert len(cors.get("AllowMethods", [])) == 3

    # Cross-check against handler.CORS_HEADERS contract
    assert handler.CORS_HEADERS["Access-Control-Allow-Origin"] in cors["AllowOrigins"]
    for header_name in handler.CORS_HEADERS["Access-Control-Allow-Headers"].split(","):
        assert header_name.strip() in cors["AllowHeaders"]
    for method in handler.CORS_HEADERS["Access-Control-Allow-Methods"].split(","):
        assert method.strip() in cors["AllowMethods"]


def test_risk_engine_function_properties_policies_and_environment() -> None:
    resources = _load_template()["Resources"]
    fn = resources.get("RiskEngineFunction")
    assert isinstance(fn, dict)
    assert fn.get("Type") == "AWS::Serverless::Function"

    props = fn.get("Properties", {})
    code_uri = props.get("CodeUri")
    assert isinstance(code_uri, str)
    assert code_uri.rstrip("/") == "lambdas/risk_engine"
    code_dir = (ROOT_DIR / code_uri.rstrip("/")).resolve()
    assert code_dir.is_dir()
    assert (code_dir / "handler.py").is_file()
    assert (code_dir / "engine.py").is_file()
    assert (code_dir / "live_data.py").is_file()
    assert (code_dir / "secrets_client.py").is_file()
    assert (code_dir / "requirements.txt").is_file()
    assert callable(handler.lambda_handler)

    assert props.get("Handler") == "handler.lambda_handler"
    assert props.get("Runtime") == "python3.12"
    assert props.get("Timeout") == 15
    assert props.get("MemorySize") == 256

    policies = props.get("Policies", [])
    assert isinstance(policies, list)
    assert {"DynamoDBCrudPolicy": {"TableName": {"Ref": "TripsTable"}}} in policies
    assert {"DynamoDBCrudPolicy": {"TableName": {"Ref": "StationsTable"}}} in policies
    assert {
        "SNSPublishMessagePolicy": {
            "TopicName": {"Fn::GetAtt": ["FogAlertsTopic", "TopicName"]}
        }
    } in policies
    assert {
        "Statement": [
            {
                "Effect": "Allow",
                "Action": ["secretsmanager:GetSecretValue"],
                "Resource": {
                    "Fn::Sub": "arn:aws:secretsmanager:${AWS::Region}:${AWS::AccountId}:secret:fog-mode/*"
                },
            }
        ]
    } in policies

    env_vars = props.get("Environment", {}).get("Variables", {})
    assert isinstance(env_vars, dict)
    assert "AWS_REGION" not in env_vars
    assert "AWS_ENDPOINT_URL" not in env_vars
    assert "RAIL_API_KEY" not in env_vars
    assert "RAIL_API_URL" not in env_vars
    assert "USE_LIVE_RAIL_API" not in env_vars
    assert "ENABLE_LIVE_WEATHER" not in env_vars
    assert set(env_vars.keys()) == {
        "TRIPS_TABLE",
        "STATIONS_TABLE",
        "SNS_TOPIC_ARN",
        "SECRET_NAME",
    }
    assert env_vars["TRIPS_TABLE"] == {"Ref": "TripsTable"}
    assert env_vars["STATIONS_TABLE"] == {"Ref": "StationsTable"}
    assert env_vars["SNS_TOPIC_ARN"] == {"Ref": "FogAlertsTopic"}
    assert env_vars["SECRET_NAME"] == {"Ref": "SecretName"}

    # Verify handler.get_config() consumes these exact env vars cleanly in ap-south-1
    resolved_cfg = handler.get_config(
        {
            "AWS_REGION": "ap-south-1",
            "TRIPS_TABLE": "fog-mode-TripsTable-XYZ",
            "STATIONS_TABLE": "fog-mode-StationsTable-XYZ",
            "SNS_TOPIC_ARN": "arn:aws:sns:ap-south-1:123456789012:FogAlertsTopic",
            "SECRET_NAME": "fog-mode/prod/credentials",
        }
    )
    assert resolved_cfg["endpoint_url"] is None
    assert resolved_cfg["region_name"] == "ap-south-1"
    assert resolved_cfg["trips_table"] == "fog-mode-TripsTable-XYZ"
    assert resolved_cfg["stations_table"] == "fog-mode-StationsTable-XYZ"
    assert resolved_cfg["sns_topic_arn"] == "arn:aws:sns:ap-south-1:123456789012:FogAlertsTopic"
    assert resolved_cfg["secret_name"] == "fog-mode/prod/credentials"


def test_risk_engine_function_events_match_handler_contract() -> None:
    resources = _load_template()["Resources"]
    http_api_id, _ = _find_http_api_resource(resources)
    events = resources["RiskEngineFunction"]["Properties"].get("Events", {})
    assert isinstance(events, dict)

    http_events = [e for e in events.values() if isinstance(e, dict) and e.get("Type") == "HttpApi"]
    assert len(http_events) == 4
    by_path = {e.get("Properties", {}).get("Path"): e.get("Properties", {}) for e in http_events}
    assert set(by_path.keys()) == {"/evaluate-trip", "/resolve-journey", "/trips", "/stations"}
    for http_props in by_path.values():
        assert http_props.get("ApiId") == {"Ref": http_api_id}
    assert by_path["/evaluate-trip"].get("Method") == "POST"
    assert by_path["/resolve-journey"].get("Method") == "POST"
    assert by_path["/trips"].get("Method") == "GET"
    assert by_path["/stations"].get("Method") == "GET"

    sched_events = [e for e in events.values() if isinstance(e, dict) and e.get("Type") == "Schedule"]
    assert len(sched_events) == 1
    sched_props = sched_events[0].get("Properties", {})
    assert sched_props.get("Schedule") == "rate(5 minutes)"
    raw_input = sched_props.get("Input")
    assert isinstance(raw_input, str), "Schedule Input must be a JSON string"
    parsed_input = json.loads(raw_input)
    assert parsed_input == {"source": "fog-mode.scheduler"}
    assert handler._is_scheduled_event(parsed_input) is True


def test_stack_outputs() -> None:
    template = _load_template()
    http_api_id, _ = _find_http_api_resource(template["Resources"])
    outputs = template["Outputs"]

    expected_outputs = {
        "ApiEndpoint": {
            "Fn::Sub": f"https://${{{http_api_id}}}.execute-api.${{AWS::Region}}.amazonaws.com"
        },
        "TripsTableName": {"Ref": "TripsTable"},
        "StationsTableName": {"Ref": "StationsTable"},
        "FogAlertsTopicArn": {"Ref": "FogAlertsTopic"},
    }
    for name, expected_value in expected_outputs.items():
        assert name in outputs, f"Missing stack Output {name!r}"
        assert isinstance(outputs[name], dict)
        assert outputs[name].get("Value") == expected_value


def test_samconfig_toml_production_deployment_settings() -> None:
    cfg = _load_samconfig()
    assert cfg.get("version") == 0.1

    deploy_params = cfg.get("default", {}).get("deploy", {}).get("parameters", {})
    assert isinstance(deploy_params, dict)
    assert deploy_params.get("stack_name") == "fog-mode"
    assert deploy_params.get("region") == "ap-south-1"
    assert deploy_params.get("capabilities") == "CAPABILITY_IAM"
    assert deploy_params.get("resolve_s3") is True


def test_cfn_yaml_parser_handles_intrinsics_and_rejects_malformed() -> None:
    sample = """
    AWSTemplateFormatVersion: '2010-09-09'
    Resources:
      Fn:
        Properties:
          Policies:
            - DynamoDBCrudPolicy:
                TableName: !Ref MyTable
            - SNSPublishMessagePolicy:
                TopicName: !GetAtt MyTopic.TopicName
          Cors:
            AllowOrigins: ["*"]
          SubVal: !Sub "https://${Api}.execute-api.${AWS::Region}.amazonaws.com"
    """
    doc = parse_cfn_yaml(sample)
    assert doc["Resources"]["Fn"]["Properties"]["Policies"] == [
        {"DynamoDBCrudPolicy": {"TableName": {"Ref": "MyTable"}}},
        {"SNSPublishMessagePolicy": {"TopicName": {"Fn::GetAtt": ["MyTopic", "TopicName"]}}},
    ]
    assert doc["Resources"]["Fn"]["Properties"]["Cors"]["AllowOrigins"] == ["*"]
    assert doc["Resources"]["Fn"]["Properties"]["SubVal"] == {
        "Fn::Sub": "https://${Api}.execute-api.${AWS::Region}.amazonaws.com"
    }

    with pytest.raises(CfnYamlError):
        parse_cfn_yaml("Resources:\n  Bad: [1, 2\n")
