const motionKeyframes =
  /(?:^|:)animate-(?:value-swap|fade-in|seat-pick|ticket-in)$/;

/**
 * ADR 0063의 감소된 모션 규칙을 어긴 요소를 찾는다.
 * 이 계획의 `animate-*` 키프레임은 `motion-safe:`로만 붙인다.
 * `transition-*`은 요소마다 달라 호출한 테스트가 `motion-reduce:transition-none`을 직접 확인한다.
 */
export function motionViolations(root: ParentNode): string[] {
  const violations: string[] = [];
  for (const element of root.querySelectorAll('[class]')) {
    for (const token of (element.getAttribute('class') ?? '').split(/\s+/)) {
      if (motionKeyframes.test(token) && !token.startsWith('motion-safe:'))
        violations.push(`${token} (motion-safe: 접두사 없음)`);
    }
  }
  return violations;
}
