"""Read-only end-to-end check for the private etc-nix example chain."""

# Pin both values. The genesis hash does not encode the chain ID.
_CHAIN_ID = "0x20a81"
_GENESIS = "0x12cc331b39571efd31c02c73e2eda6a5fb691aedbb68120ef8b1629b93024cd9"
# Service allowlist only. The configuration selects every participant.
_LOCAL_SERVICES = ["core-geth", "fukuii", "getc", "netc", "retc"]

def _hex(value):
    if type(value) != "string" or not value.startswith("0x") or len(value) < 3:
        return False
    for i in range(2, len(value)):
        if value[i] not in "0123456789abcdef":
            return False
    return True

def _rpc(plan, client, method, params, extract, wait = False):
    label = client + " " + method
    extract["rpc"] = 'if .jsonrpc == "2.0" and .id == 1 and .error == null and has("result") then "ok" else "error" end'
    if wait:
        extract["ready"] = 'if .result == null and .error == null then "pending" else "ready" end'
    recipe = PostHttpRequestRecipe(
        port_id = "rpc",
        endpoint = "/",
        content_type = "application/json",
        body = json.encode({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}),
        extract = extract,
    )
    if wait:
        response = plan.wait(
            service_name = client,
            recipe = recipe,
            field = "extract.ready",
            assertion = "==",
            target_value = "ready",
            interval = "1s",
            timeout = "30s",
            description = label,
        )
    else:
        response = plan.request(service_name = client, recipe = recipe, acceptable_codes = [200], description = label)
    plan.verify(response["code"], "==", 200, description = label + " HTTP status")
    plan.verify(response["extract.rpc"], "==", "ok", description = label + " JSON-RPC response")
    return response

def _identity(plan, client):
    chain = _rpc(plan, client, "eth_chainId", [], {"id": '.result // ""'})
    plan.verify(chain["extract.id"], "==", _CHAIN_ID, description = client + " local chain ID")
    genesis = _rpc(plan, client, "eth_getBlockByNumber", ["0x0", False], {"hash": '.result.hash // ""'})
    plan.verify(genesis["extract.hash"], "==", _GENESIS, description = client + " local genesis")

def _receipt(plan, client, tx_hash, height):
    receipt = _rpc(plan, client, "eth_getTransactionReceipt", [tx_hash], {
        "tx": '.result.transactionHash // ""',
        "height": '.result.blockNumber // ""',
        "block": '.result.blockHash // ""',
        "status": '.result.status // ""',
    }, wait = True)
    plan.verify(receipt["extract.tx"], "==", tx_hash, description = client + " receipt transaction")
    plan.verify(receipt["extract.height"], "==", height, description = client + " receipt height")
    plan.verify(receipt["extract.status"], "==", "0x1", description = client + " successful execution")
    return receipt["extract.block"]

def _block(plan, client, tx_hash, height):
    block = _rpc(plan, client, "eth_getBlockByNumber", [height, False], {
        "height": '.result.number // ""',
        "hash": '.result.hash // ""',
        "root": '.result.stateRoot // ""',
        "valid": 'if ([.result.hash, .result.stateRoot] | all(type == "string" and test("^0x[0-9a-f]{64}$"))) then "ok" else "invalid" end',
        "included": 'if (.result.transactions | type) == "array" and ([.result.transactions[] | select(. == ' + json.encode(tx_hash) + ')] | length) == 1 then "yes" else "no" end',
    })
    plan.verify(block["extract.height"], "==", height, description = client + " canonical height")
    plan.verify(block["extract.valid"], "==", "ok", description = client + " header hashes")
    plan.verify(block["extract.included"], "==", "yes", description = client + " transaction inclusion")
    return block["extract.hash"], block["extract.root"]

def _check_config(network, clients, tx_hash, block_number):
    """Validate the whole file before scheduling requests. Also used by the offline checker."""
    if network != "local-devnet":
        fail("network must be local-devnet")
    if type(clients) != "list" or len(clients) < 2 or len(clients) > len(_LOCAL_SERVICES):
        fail("clients must list two to five distinct local services")
    seen = []
    for client in clients:
        if type(client) != "string" or client not in _LOCAL_SERVICES:
            fail("clients must contain only known local service names")
        if client in seen:
            fail("clients must not contain duplicates")
        seen.append(client)
    if not _hex(tx_hash) or len(tx_hash) != 66:
        fail("expected a lowercase 32-byte transaction hash")
    if not _hex(block_number) or block_number[2] == "0" or len(block_number) > 18:
        fail("expected a positive canonical hex block number")
    return {"mode": "config-only", "qualification": False, "network": network, "clients": clients}

def run(plan, network, clients, tx_hash, block_number):
    """Check a known successful transaction at one canonical height, never latest."""
    _check_config(network, clients, tx_hash, block_number)
    for client in clients:
        _identity(plan, client)

    # Compare future references via plan.verify. Starlark equality would
    # compare placeholder strings before any RPC responses are available.
    reference = None
    for client in clients:
        receipt_block = _receipt(plan, client, tx_hash, block_number)
        block, root = _block(plan, client, tx_hash, block_number)
        plan.verify(receipt_block, "==", block, description = client + " canonical receipt")
        if reference == None:
            reference = (block, root, client)
        else:
            pair = reference[2] + " and " + client
            plan.verify(block, "==", reference[0], description = pair + " matching block hash")
            plan.verify(root, "==", reference[1], description = pair + " matching state root")

    return {
        "scenario": "local-transaction-v1",
        "qualification": False,
        "network": network,
        "clients": clients,
        "tx_hash": tx_hash,
        "block_number": block_number,
        "block_hash": reference[0],
        "state_root": reference[1],
    }
