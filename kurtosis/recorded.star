"""Only the Kurtosis operations used by devnet/main.star, backed by supplied observations."""

def PostHttpRequestRecipe(port_id, endpoint, content_type, body, extract):
    if port_id != "rpc" or endpoint != "/" or content_type != "application/json":
        fail("unexpected RPC endpoint")
    return struct(body = body, extract = extract)

def _request(service_name, recipe, acceptable_codes, description):
    if acceptable_codes != [200]:
        fail("unexpected HTTP status policy")
    return reply(service_name, recipe.body, recipe.extract)

def _wait(service_name, recipe, field, assertion, target_value, interval, timeout, description):
    if interval != "1s" or timeout != "30s" or assertion != "==":
        fail("unexpected receipt wait policy")
    # Tests can supply a pending receipt. Recorded traces supply the final observation.
    for _ in range(2):
        observed = reply(service_name, recipe.body, recipe.extract)
        if observed[field] == target_value:
            return observed
    fail("timeout waiting for " + description)

def _verify(value, assertion, target_value, description):
    if assertion != "==" or value != target_value:
        fail(description)

plan = struct(request = _request, wait = _wait, verify = _verify)
