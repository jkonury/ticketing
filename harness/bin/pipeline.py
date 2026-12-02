#!/usr/bin/env python3
"""파이프라인 상태 파일을 다룬다. 스킬(`/implement` 등)이 Bash로 호출한다.

  pipeline.py start --plan <계획 경로> [--base <SHA>] [--force]  상태 생성. 세션 바인딩은 PostToolUse 훅이 한다
  pipeline.py task <id> [--ac '<명령>']...         현재 task 전환. AC가 있으면 게이트가 AC를 실행한다
  pipeline.py verify --config <gate-rules.toml>    현재 변경을 검증. 미검증·미해결이면 종료 코드 1
  pipeline.py resume                               다른 세션에서 이어 갈 때 세션 바인딩을 푼다(다음 훅이 다시 묶음)
  pipeline.py status                               상태 출력
  pipeline.py tasks [--plan <계획 경로>]            계획 task마다 마지막 게이트 결과 확인. 통과 기록이 없으면 종료 코드 1
  pipeline.py end                                  상태 삭제(마지막 상태를 출력)
"""

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lib import gate, metrics, state  # noqa: E402

TASK_HEADING = re.compile(r'^###\s+(T\d+)\.', re.MULTILINE)


def _plan_key(root: Path, plan: str) -> Path:
    return (root / plan).resolve()


def task_report(root: Path, plan: str) -> int:
    """계획의 task(그리고 계획 밖에서 등록한 task)마다 마지막 게이트 결과를 출력한다."""
    plan_path = _plan_key(root, plan)
    if not plan_path.is_file():
        print(f'계획 파일이 없다: {plan}', file=sys.stderr)
        return 1
    planned = TASK_HEADING.findall(plan_path.read_text(encoding='utf-8'))
    if not planned:
        print('계획에서 `### T<n>.` 형식의 task를 찾지 못했다.', file=sys.stderr)
        return 1
    last: dict[str, dict[str, Any]] = {}
    unresolved: set[str] = set()
    for row in metrics.load(root):
        # '_'는 task 등록 전에 Stop 훅이 검사한 기록이다.
        if row.get('event') != 'gate' or row.get('task_id') in (None, '_'):
            continue
        if _plan_key(root, row.get('plan', '')) == plan_path:
            last[row['task_id']] = row
            if row.get('outcome') == 'unresolved':
                unresolved.add(row['task_id'])
    failed = False
    for task_id in planned + [t for t in last if t not in planned]:
        row = last.get(task_id)
        if row is None:
            result = '게이트 기록 없음'
        elif row['outcome'] == 'passed':
            result = 'passed'
        else:
            result = f'마지막 게이트 {row["outcome"]}'
        failed = failed or result != 'passed'
        notes = [] if task_id in planned else ['계획 밖 task']
        if result == 'passed' and task_id in unresolved:
            notes.append('미해결 뒤 재등록')
        note = f'  ({", ".join(notes)})' if notes else ''
        print(f'{task_id}\t{result}\t차단 {row["gate_blocks"] if row else 0}{note}')
    if failed:
        print('마지막 게이트 결과가 통과가 아닌 task가 있다.', file=sys.stderr)
    return 1 if failed else 0


def verify(root: Path, current: dict[str, Any], config: Path) -> int:
    task = current.get('task')
    if not current.get('session_id') or task is None:
        print('세션 바인딩과 현재 task 등록이 필요하다.', file=sys.stderr)
        return 1
    if not gate.changed_files(root):
        print('검증할 변경이 없다.', file=sys.stderr)
        return 1
    reason = gate.evaluate(root, current, root / config)
    if reason:
        print(reason, file=sys.stderr)
        return 1
    if task['gate_unresolved']:
        print('검증 게이트 차단 상한을 넘어 현재 task가 미해결 상태다.', file=sys.stderr)
        return 1
    if task.get('last_pass_fingerprint') != gate.fingerprint(root):
        print('현재 변경에 대한 검사 통과 기록이 없다.', file=sys.stderr)
        return 1
    print(f'{task["id"]} 검증을 통과했다.')
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog='pipeline.py')
    sub = parser.add_subparsers(dest='cmd', required=True)
    start = sub.add_parser('start')
    start.add_argument('--plan', required=True)
    start.add_argument('--base', help='최종 리뷰의 기준 커밋 SHA')
    start.add_argument('--force', action='store_true')
    task = sub.add_parser('task')
    task.add_argument('id')
    task.add_argument('--ac', action='append', default=[])
    verify_parser = sub.add_parser('verify')
    verify_parser.add_argument('--config', type=Path, required=True)
    tasks_parser = sub.add_parser('tasks')
    tasks_parser.add_argument('--plan', help='생략하면 활성 파이프라인의 계획')
    for name in ('resume', 'status', 'end'):
        sub.add_parser(name)
    args = parser.parse_args(argv)

    root = state.repo_root(Path.cwd())
    current = state.load(root)

    if args.cmd == 'tasks':
        plan = args.plan or (current or {}).get('plan')
        if not plan:
            print('확인할 계획이 없다. 활성 파이프라인이 없으면 --plan을 지정한다.', file=sys.stderr)
            return 1
        return task_report(root, plan)
    if args.cmd == 'start':
        if current is not None and not args.force:
            print(f'이미 진행 중인 파이프라인이 있다: {current.get("plan")}. '
                  '이어 가려면 resume, 새로 시작하려면 --force.', file=sys.stderr)
            return 1
        previous = current
        current = {
            'version': 1, 'run_id': str(uuid4()), 'plan': args.plan, 'session_id': None, 'tool': None,
            'started_at': state.now(), 'base_commit': args.base, 'task': None,
        }
        state.save(root, current)
        if previous and previous.get('task'):
            metrics.record(root, previous, 'task_ended', reason='replaced')
    elif current is None:
        print('진행 중인 파이프라인이 없다.', file=sys.stderr)
        return 1
    elif args.cmd == 'task':
        previous = current
        current = {**current, 'task': state.new_task(args.id, args.ac)}
        state.save(root, current)
        if previous.get('task'):
            metrics.record(root, previous, 'task_ended', reason='task_changed')
    elif args.cmd == 'resume':
        current['session_id'] = None
        state.save(root, current)
    elif args.cmd == 'verify':
        return verify(root, current, args.config)
    elif args.cmd == 'end':
        state.clear(root)
        if current.get('task'):
            metrics.record(root, current, 'task_ended', reason='pipeline_ended')

    print(json.dumps(current, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    sys.exit(main())
