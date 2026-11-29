#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."
source scripts/agent/test/gradle-lock.sh

if (($# == 0)); then
  set -- core core-batch payment payment-batch settlement settlement-batch realtime gateway fake-pg
fi

for module in "$@"; do
  case "$module" in
    core|core-batch|payment|payment-batch|settlement|settlement-batch|realtime|gateway|fake-pg) ;;
    *)
      echo "지원하지 않는 이미지 모듈: $module" >&2
      exit 1
      ;;
  esac
done

gradle_lock_prepare
for module in "$@"; do
  "${GRADLE_PREFIX[@]}" ./gradlew ":${module}:bootJar"
  docker buildx build --load -f docker/jvm.Dockerfile --build-arg "MODULE=$module" \
    -t "ticketing/$module:local" .
done
