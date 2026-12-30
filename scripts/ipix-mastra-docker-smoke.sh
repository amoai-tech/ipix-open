#!/usr/bin/env bash
# Adapted from Open-mde PR #57: disposable, no-network, no secrets, no persistent data.
set -euo pipefail
cd "$(dirname "$0")/.."
image="${1:?Pass the already-built managed Mastra image tag}"
name="ipix-mastra-smoke-$(id -u)-$$"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT
expected="$(jq -er '.dependencies["@mastra/core"]' ipix-mastra-runtime/package.json)"
cli="$(jq -er '.dependencies.mastra' ipix-mastra-runtime/package.json)"
# The vendor runtime is a separate immutable artifact; never relax local harness version checks.
# The local harness image is agent-mastra/Dockerfile: its pinned Bun (1.4.5 since OpenBot v1.3.0).
agents="openbot" # the roster by default: the Planner is registered only when IPIX_PLANNER_ENABLED=true (IPI-1552)
expected_bun="$(sed -nE 's#^FROM oven/bun[:]([0-9.]+)-alpine@sha256:[0-9a-f]{64}$#\1#p' agent-mastra/Dockerfile)"
[[ "$expected_bun" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
case "${2:-}" in
  '') [[ "$#" == 1 ]] ;;
  --native-runtime)
    [[ "$#" == 2 ]]
    expected="$(jq -er '.dependencies["@mastra/core"]' agent-mastra/package.json)"
    cli="$(jq -er '.dependencies.mastra' agent-mastra/package.json)"
    ;;
  --vendor-runtime)
    [[ "$#" == 2 ]]
    test "$image" = "$(jq -er .managedMastraImage config/openbot-runtime.json)"
    expected="$(jq -er .managedMastraCore config/openbot-runtime.json)"
    cli="$(jq -er .managedMastraCli config/openbot-runtime.json)"
    expected_bun="$(jq -er .managedMastraBun config/openbot-runtime.json)"
    agents="openbot"
    ;;
  *) echo "Unknown Mastra smoke mode" >&2; exit 2 ;;
esac

common=(--network none -e MANAGED_AGENT_TOKEN=qa-fixture-only -e DO_NOT_TRACK=1 -e MASTRA_TELEMETRY_DISABLED=true)
# Each provider runs with the flag unset (the roster OpenBot's New Bot form needs); one more run switches the Planner on.
for run in openai anthropic anthropic+planner; do
  provider="${run%%+*}"
  [[ "$run" != *+planner || "${2:-}" != --vendor-runtime ]] || continue # the vendor image has no Planner
  if [[ "$provider" = openai ]]; then
    model=(-e BOT_PROVIDER=openai -e BOT_MODEL=gpt-4o-mini -e ANTHROPIC_BASE_URL= -e OPENAI_BASE_URL=http://127.0.0.1:9/v1 -e OPENAI_API_KEY=fixture-only)
  else
    model=(-e BOT_PROVIDER=anthropic -e BOT_MODEL=claude-sonnet-5-5 -e OPENAI_BASE_URL= -e ANTHROPIC_BASE_URL=http://127.0.0.1:9 -e ANTHROPIC_API_KEY=fixture-only)
  fi
  run_agents="$agents"; planner=()
  if [[ "$run" = *+planner ]]; then run_agents="openbot,production-planner"; planner=(-e IPIX_PLANNER_ENABLED=true); fi
  docker run -d --pull=never --name "$name" "${common[@]}" "${model[@]}" ${planner[@]+"${planner[@]}"} "$image" >/dev/null
  ready=false
  for _ in $(seq 1 30); do
    if [[ "$(docker inspect -f '{{.State.Running}}' "$name")" = false ]]; then
      docker logs "$name"
      exit 1
    fi
    if docker exec "$name" bun -e 'const r=await fetch("http://127.0.0.1:4213/health",{signal:AbortSignal.timeout(1000)});if(!r.ok)process.exit(1)' >/dev/null 2>&1; then ready=true; break; fi
    # Jittered, as every wait here is (tests/retry-jitter-guard.test.ts).
    sleep "$((1 + RANDOM % 2))"
  done
  if [[ "$ready" != true ]]; then
    echo "::error::$provider native Mastra health not ready"
    docker logs "$name" || true
    exit 1
  fi
  docker exec -e EXPECTED_AGENTS="$run_agents" -e EXPECTED_CORE="$expected" -e EXPECTED_CLI="$cli" -e EXPECTED_BUN="$expected_bun" "$name" bun -e '
    const base="http://127.0.0.1:4213";
    const token=process.env.MANAGED_AGENT_TOKEN;
    for(const path of ["/api/agents","/openbot/capabilities"]){
      for(const [credential,status] of [[null,401],["wrong-fixture",401],[token,200]]){
        const r=await fetch(base+path,{headers:credential?{"x-openbot-agent-token":credential}:{},signal:AbortSignal.timeout(5000)});
        if(r.status!==status)throw Error("Unexpected authorization status for "+path);
        if(r.ok){
          const body=await r.json();
          if(path==="/api/agents" && Object.keys(body).sort().join(",")!==process.env.EXPECTED_AGENTS.split(",").sort().join(","))throw Error("Unexpected agent roster");
          if(path.endsWith("/capabilities") && body.custom?.["openbot.runGuidance"]?.version!==1)throw Error("Missing guidance contract");
        }
      }
    }
    if(process.env.EXPECTED_AGENTS.includes("production-planner")){
    const refused=await fetch(base+"/api/agents/production-planner/stream",{method:"POST",headers:{"x-openbot-agent-token":token,"content-type":"application/json"},body:"{}",signal:AbortSignal.timeout(5000)});
    if(refused.status!==403)throw Error("Planner run was not refused without a customer grant");
    }
    const core=await Bun.file("/app/.mastra/output/node_modules/@mastra/core/package.json").json();
    const cli=await Bun.file("/app/node_modules/mastra/package.json").json();
    if(core.version!==process.env.EXPECTED_CORE || cli.version!==process.env.EXPECTED_CLI)throw Error("Bundled Core or installed CLI version mismatch");
    if(Bun.version!==process.env.EXPECTED_BUN)throw Error("Bun runtime version mismatch");
    console.log("PASS: "+process.env.BOT_PROVIDER+" Core "+core.version+" CLI "+cli.version+" health, roster, auth and guidance");
  '
  cleanup
done
