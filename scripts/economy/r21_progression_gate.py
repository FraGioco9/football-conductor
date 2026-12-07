"""Offline evidence gate; does not certify or invent native coefficients."""
import math

def validate_trajectory(rows, attributes):
    if not rows or not attributes or len(set(attributes)) != len(attributes):
        raise ValueError("missing trajectory or attribute schema")
    previous = None
    for row in rows:
        if set(row) != set(attributes):
            raise ValueError("attribute coverage mismatch")
        if any(type(v) is not int or not 1 <= v <= 99 for v in row.values()):
            raise ValueError("invalid attribute")
        if previous is not None and any(row[a] < previous[a] for a in attributes):
            raise ValueError("attribute decline")
        previous = row
    return True

def require_sport_evidence(evidence):
    """Fail closed until native calibration and independent validation exist."""
    required = ("native_rules_version", "native_commit", "calibration_artifact",
                "independent_validation_artifact", "synthetic_model_version")
    if any(not isinstance(evidence.get(k), str) or not evidence[k].strip() for k in required):
        raise ValueError("missing sport evidence")
    if evidence.get("mode") != "certified" or evidence.get("declines") != 0:
        raise ValueError("uncertified sport evidence")
    # Metadata admission is not proof of artifact authenticity or statistical parity.
    return True

def self_test():
    assert validate_trajectory([{"a": 60},{"a": 60},{"a": 99}], ["a"])
    for rows in ([{"a":60},{"a":59}],[{"a":100}],[{"a":True}]):
        try:
            validate_trajectory(rows, ["a"])
        except ValueError:
            pass
        else:
            raise AssertionError("invalid trajectory admitted")
    try:
        require_sport_evidence({"mode":"isolated-test-only"})
    except ValueError:
        pass
    else:
        raise AssertionError("provisional evidence admitted")

if __name__ == "__main__":
    self_test()
    print("R21 progression gate checks passed; native certification pending")
