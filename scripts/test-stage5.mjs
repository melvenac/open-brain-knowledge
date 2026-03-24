/**
 * test-stage5.mjs — Manual test harness for updateAgentsSessionLog (Stage 5)
 *
 * Tests the function BEFORE it is wired into vault-writer.mjs.
 * Run after Task 2 is complete: node test-stage5.mjs
 */

import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { updateAgentsSessionLog } from './vault-writer.mjs';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`  FAIL: ${message}`);
    failed++;
  } else {
    console.log(`  PASS: ${message}`);
    passed++;
  }
}

function makeProjectDir(name) {
  const dir = join(tmpdir(), `stage5-test-${name}-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function makeSessionsDir(projectDir) {
  const sessionsDir = join(projectDir, '.agents', 'SESSIONS');
  mkdirSync(sessionsDir, { recursive: true });
  return sessionsDir;
}

/** Build a realistic empty session template */
function emptySessionTemplate(n = 1) {
  return `# Session ${n} — 2026-03-23

> **Objective:** Test session
> **Status:** In Progress

---

## Pre-Session Checklist

- [ ] Read SUMMARY.md

---

## Objective & Plan

**Goal:** Test

**Approach:**
1.
2.

**User Approval:** [ ] Approved / [ ] Modified

---

## Work Log

### What Was Done
-

### Files Modified
-

### Files Created
-

---

## Gotchas & Lessons Learned

<!-- Hard-won knowledge that should persist across sessions -->

-

---

## Decisions Made

<!-- Reference ADR numbers if logged in DECISIONS.md -->

-

---

## Post-Session Checklist

- [ ] Session log completed (this file)

---

## Next Session Recommendations

<!-- What should the next session focus on? -->

-
`;
}

/** Sample data matching real vault-writer extraction format */
const SAMPLE_WHAT = [
  '- User asked to implement Stage 5 safety net',
  '- Reviewed session template structure',
];
const SAMPLE_FILES = [
  'scripts/vault-writer.mjs',
  'scripts/test-stage5.mjs',
];
const SAMPLE_DECISIONS = [
  'Use highest-numbered In Progress session to avoid clobbering earlier sessions',
  'Only fill empty placeholder lines, never overwrite existing content',
];
const SAMPLE_GOTCHAS = [
  'Session files use ### for Work Log subsections but ## for top-level Gotchas/Decisions',
];

const SAFETY_NET_NOTE =
  '> *Auto-completed by vault-writer safety net. Run /end for full close-out (SUMMARY, INBOX, DECISIONS).*';

// ---------------------------------------------------------------------------
// Test 1: fills empty session log
// ---------------------------------------------------------------------------

console.log('\nTest 1: fills empty session log');
{
  const dir = makeProjectDir('t1');
  const sessionsDir = makeSessionsDir(dir);
  writeFileSync(join(sessionsDir, 'Session_1.md'), emptySessionTemplate(1));

  await updateAgentsSessionLog(dir, SAMPLE_WHAT, SAMPLE_FILES, SAMPLE_DECISIONS, SAMPLE_GOTCHAS);

  const result = readFileSync(join(sessionsDir, 'Session_1.md'), 'utf8');

  // Status changed
  assert(result.includes('**Status:** Completed'), 'Status changed to Completed');

  // Safety net note present
  assert(result.includes(SAFETY_NET_NOTE), 'Safety net note added');

  // What Was Done filled
  const whatWasDoneSection = result.split('### What Was Done')[1]?.split('###')[0] || '';
  assert(!(/^\s*-\s*$/m.test(whatWasDoneSection)), 'What Was Done should not have empty placeholders');
  assert(whatWasDoneSection.includes('- User asked to implement Stage 5'), 'What Was Done contains first item');

  // Files Modified filled
  const filesModifiedSection = result.split('### Files Modified')[1]?.split('###')[0] || '';
  assert(!(/^\s*-\s*$/m.test(filesModifiedSection)), 'Files Modified should not have empty placeholders');
  assert(filesModifiedSection.includes('scripts/vault-writer.mjs'), 'Files Modified contains file path');

  // Gotchas filled
  const gotchasSection = result.split('## Gotchas & Lessons Learned')[1]?.split(/\n## /)[0] || '';
  assert(!(/^\s*-\s*$/m.test(gotchasSection)), 'Gotchas should not have empty placeholders');
  assert(gotchasSection.includes('Session files use ###'), 'Gotchas contains entry');

  // Decisions filled
  const decisionsSection = result.split('## Decisions Made')[1]?.split(/\n## /)[0] || '';
  assert(!(/^\s*-\s*$/m.test(decisionsSection)), 'Decisions should not have empty placeholders');
  assert(decisionsSection.includes('Use highest-numbered'), 'Decisions contains entry');

  rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Test 2: preserves sections already filled by /end
// ---------------------------------------------------------------------------

console.log('\nTest 2: preserves sections already filled by /end');
{
  const dir = makeProjectDir('t2');
  const sessionsDir = makeSessionsDir(dir);

  // Pre-fill What Was Done, Files Modified, and Decisions (as /end would)
  const prefilled = emptySessionTemplate(2)
    .replace(
      '### What Was Done\n-',
      '### What Was Done\n- User ran /end manually\n- Reviewed results'
    )
    .replace(
      '### Files Modified\n-',
      '### Files Modified\n- `src/auth.ts`\n- `src/utils.ts`'
    )
    .replace(
      '## Decisions Made\n\n<!-- Reference ADR numbers if logged in DECISIONS.md -->\n\n-',
      '## Decisions Made\n\n<!-- Reference ADR numbers if logged in DECISIONS.md -->\n\n- Use JWT for auth tokens'
    );

  writeFileSync(join(sessionsDir, 'Session_2.md'), prefilled);

  await updateAgentsSessionLog(dir, SAMPLE_WHAT, SAMPLE_FILES, SAMPLE_DECISIONS, SAMPLE_GOTCHAS);

  const result = readFileSync(join(sessionsDir, 'Session_2.md'), 'utf8');

  // Pre-filled sections preserved (not overwritten)
  assert(result.includes('- User ran /end manually'), 'What Was Done preserved (not overwritten)');
  assert(!result.includes('- User asked to implement Stage 5'), 'What Was Done NOT overwritten with new items');
  assert(result.includes('- `src/auth.ts`'), 'Files Modified preserved');
  assert(result.includes('- Use JWT for auth tokens'), 'Decisions preserved');

  // Gotchas WAS empty, should now be filled
  const gotchasSection = result.split('## Gotchas & Lessons Learned')[1]?.split(/\n## /)[0] || '';
  assert(!(/^\s*-\s*$/m.test(gotchasSection)), 'Empty Gotchas section filled');
  assert(gotchasSection.includes('Session files use ###'), 'Gotchas contains entry from safety net');

  rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Test 3: skips when no .agents directory
// ---------------------------------------------------------------------------

console.log('\nTest 3: skips when no .agents directory');
{
  const dir = makeProjectDir('t3');
  // No .agents/ created

  let threw = false;
  try {
    await updateAgentsSessionLog(dir, SAMPLE_WHAT, SAMPLE_FILES, SAMPLE_DECISIONS, SAMPLE_GOTCHAS);
  } catch {
    threw = true;
  }

  assert(!threw, 'Does not throw when no .agents directory');
  assert(!existsSync(join(dir, '.agents')), '.agents directory was not created');

  rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Test 4: skips when no in-progress session
// ---------------------------------------------------------------------------

console.log('\nTest 4: skips when no in-progress session');
{
  const dir = makeProjectDir('t4');
  const sessionsDir = makeSessionsDir(dir);

  const completedSession = emptySessionTemplate(1)
    .replace('**Status:** In Progress', '**Status:** Completed');
  writeFileSync(join(sessionsDir, 'Session_1.md'), completedSession);

  const before = readFileSync(join(sessionsDir, 'Session_1.md'), 'utf8');

  let threw = false;
  try {
    await updateAgentsSessionLog(dir, SAMPLE_WHAT, SAMPLE_FILES, SAMPLE_DECISIONS, SAMPLE_GOTCHAS);
  } catch {
    threw = true;
  }

  const after = readFileSync(join(sessionsDir, 'Session_1.md'), 'utf8');

  assert(!threw, 'Does not throw when no in-progress session');
  assert(before === after, 'Completed session file not modified');

  rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Test 5: picks highest-numbered in-progress session
// ---------------------------------------------------------------------------

console.log('\nTest 5: picks highest-numbered in-progress session');
{
  const dir = makeProjectDir('t5');
  const sessionsDir = makeSessionsDir(dir);

  // Session_1 is Completed
  const s1 = emptySessionTemplate(1).replace('**Status:** In Progress', '**Status:** Completed');
  writeFileSync(join(sessionsDir, 'Session_1.md'), s1);

  // Session_2 is In Progress
  writeFileSync(join(sessionsDir, 'Session_2.md'), emptySessionTemplate(2));

  const s1Before = readFileSync(join(sessionsDir, 'Session_1.md'), 'utf8');

  await updateAgentsSessionLog(dir, SAMPLE_WHAT, SAMPLE_FILES, SAMPLE_DECISIONS, SAMPLE_GOTCHAS);

  const s1After = readFileSync(join(sessionsDir, 'Session_1.md'), 'utf8');
  const s2After = readFileSync(join(sessionsDir, 'Session_2.md'), 'utf8');

  assert(s1Before === s1After, 'Session_1 (Completed) not touched');

  const whatSection2 = s2After.split('### What Was Done')[1]?.split('###')[0] || '';
  assert(!(/^\s*-\s*$/m.test(whatSection2)), 'Session_2 (In Progress) was filled');
  assert(s2After.includes('**Status:** Completed'), 'Session_2 status updated to Completed');
  assert(s2After.includes(SAFETY_NET_NOTE), 'Session_2 has safety net note');

  rmSync(dir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

console.log(`\n${'='.repeat(50)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.error('Some tests FAILED.');
  process.exit(1);
} else {
  console.log('All tests passed.');
}
