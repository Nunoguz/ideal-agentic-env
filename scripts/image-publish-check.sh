#!/usr/bin/env bash
# Proves devops-selfhosted's image-publish.mjs with the real tools (buildx, Trivy, skopeo) against a registry on this machine:
# a clean image arrives with digest, SBOM and provenance; a second run changes nothing; a moved tag, a commit outside the default
# branch and an image with a secret in it are refused. CI runs it (fixtures.yml); nothing leaves the runner.
set -euo pipefail
plugin="$(cd "$(dirname "$0")/.." && pwd)/plugins/devops-selfhosted/skills/setup"
registry_image=registry:3.1.3@sha256:29172d09b5bc18e830ee72cb587f969766f6305b479daacab52575e1bbc27469
work="$(mktemp -d)"
clean() { docker rm -f iae-publish-registry > /dev/null 2>&1 || true; docker buildx rm iae-publish > /dev/null 2>&1 || true; rm -rf "$work"; }
trap clean EXIT
docker run -d --name iae-publish-registry -p 127.0.0.1:5055:5000 "$registry_image" > /dev/null
pin() { awk -v key="$1:" '$1 == key { print $2 }' "$plugin/optional/publish/.github/workflows/publish.yml.tmpl"; }
docker buildx create --name iae-publish --driver docker-container --driver-opt "image=$(pin BUILDKIT_IMAGE)" --bootstrap > /dev/null

cd "$work"
git init -q -b main repo
cd repo
git config user.name t && git config user.email t@example.invalid
mkdir -p .github/scripts .claude apps/web apps/leaky
cp "$plugin/templates/.github/scripts/container-scan.mjs.tmpl" .github/scripts/container-scan.mjs
cp "$plugin/optional/publish/.github/scripts/image-publish.mjs.tmpl" .github/scripts/image-publish.mjs
echo '{ "devops": { "publish": { "registry": "localhost:5055", "namespace": "demo/shop" } } }' > .claude/ideal-agentic-env.json
printf 'FROM scratch\nCOPY apps/web/page.txt /page.txt\nUSER 65532\n' > apps/web/Dockerfile
echo hello > apps/web/page.txt
printf 'FROM scratch\nCOPY apps/leaky/key.pem /key.pem\nUSER 65532\n' > apps/leaky/Dockerfile
openssl genrsa -traditional 2048 > apps/leaky/key.pem 2> /dev/null || openssl genrsa 2048 > apps/leaky/key.pem 2> /dev/null
git add -A && git commit -qm one
git update-ref refs/remotes/origin/main HEAD
export GITHUB_REPOSITORY=demo/shop DEFAULT_BRANCH=main INSECURE_REGISTRY=1 BUILDER=iae-publish SBOM_GENERATOR="$(pin SBOM_GENERATOR)"

publish() { # publish <expected exit> <image> <ref> <text expected in the output>
  local got=0
  GITHUB_SHA="$(git rev-parse HEAD)" GITHUB_REF="$3" GITHUB_OUTPUT="$work/output" GITHUB_STEP_SUMMARY="$work/summary" node .github/scripts/image-publish.mjs --image "$2" > "$work/log" 2>&1 || got=$?
  if [ "$got" != "$1" ] || ! grep -qE "$4" "$work/log"; then cat "$work/log"; echo "::error::$2 at $3 ended with $got, expected $1 and: $4"; exit 1; fi
  echo "ok   $2 at $3: exit $got, $4"
}
[ "$(node .github/scripts/image-publish.mjs --list)" = '["leaky","web"]' ]
publish 0 web refs/tags/v1.0.0 'published sha-[0-9a-f]{12}, 1\.0\.0, digest sha256:'
digest="$(sed -n 's/^digest=//p' "$work/output" | tail -1)"
grep -q "localhost:5055/demo/shop/web@$digest" "$work/summary"
docker buildx imagetools inspect "localhost:5055/demo/shop/web@$digest" --format '{{ json .SBOM }}' | grep -qi spdx
docker buildx imagetools inspect "localhost:5055/demo/shop/web@$digest" --format '{{ json .Provenance }}' | grep -qi buildkit
echo "ok   the registry has the SBOM and the provenance"
docker pull -q "localhost:5055/demo/shop/web@$digest" > /dev/null
echo "ok   the digest can be pulled"
publish 0 web refs/tags/v1.0.0 "published before, digest $digest"
publish 0 web refs/tags/v1.0.1 "added 1\.0\.1 to digest $digest" # the same commit under a second version
[ "$(sed -n 's/^digest=//p' "$work/output" | tail -1)" = "$digest" ]
publish 1 leaky refs/heads/main 'SECRET secret private-key'
if skopeo inspect --tls-verify=false --no-tags docker://localhost:5055/demo/shop/leaky:sha-"$(git rev-parse --short=12 HEAD)" > /dev/null 2>&1; then echo "::error::the leaky image reached the registry"; exit 1; fi
echo "ok   the image with a key in it never reached the registry"
echo changed > apps/web/page.txt && git commit -qam two
publish 1 web refs/heads/topic 'is not on main'
git update-ref refs/remotes/origin/main HEAD
publish 1 web refs/tags/v1.0.0 'A tag never moves'
publish 1 web refs/tags/nightly 'not a version tag'
publish 0 web refs/tags/v1.1.0 'published sha-[0-9a-f]{12}, 1\.1\.0'
echo "image-publish: all as expected"
