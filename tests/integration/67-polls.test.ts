import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PollsRepository, type PollInput } from '@symposi/data-access';
import { cleanup, clientFor, makeEvent, memberOf, organiserAal2, preflight, sql } from './harness';
import { must } from './content-helpers';

before(preflight);
after(cleanup);

const base: PollInput = { question: 'Which topic next year?', sessionId: null, startAt: null, endAt: null, allowVoteChange: false, resultsVisibility: 'always' };

async function world() {
  const { orgId, eventId } = await makeEvent();
  const scope = { organisationId: orgId, eventId };
  const editor = await organiserAal2(orgId, eventId, ['organiser_editor']);
  const admin = new PollsRepository(editor.supabase);
  const ann = await memberOf(orgId, eventId, ['attendee']);
  const bob = await memberOf(orgId, eventId, ['attendee']);
  const publish = async (over: Partial<PollInput> = {}, labels = ['Cloud', 'Data', 'People']) => {
    const poll = must(await admin.create(scope, { ...base, ...over }, labels));
    must(await admin.setStatus(poll.id, 'published'));
    const options = must(await new PollsRepository(editor.supabase).listOptions(eventId)).filter((o) => o.pollId === poll.id);
    return { poll, options };
  };
  return { orgId, eventId, scope, editor, admin, ann, bob, annRepo: new PollsRepository(ann.supabase), bobRepo: new PollsRepository(bob.supabase), publish };
}

test('an editor creates a draft with ordered answers; attendees see it only once published, and only the two visible states', async () => {
  const w = await world();
  const poll = must(await w.admin.create(w.scope, base, ['Cloud', 'Data', 'People']));
  assert.equal(poll.status, 'draft');
  assert.deepEqual(must(await w.annRepo.list(w.eventId)), [], 'a draft is hidden from attendees');
  assert.equal(must(await w.admin.list(w.eventId)).length, 1, 'but not from organisers');
  must(await w.admin.setStatus(poll.id, 'published'));
  assert.deepEqual(must(await w.annRepo.list(w.eventId)).map((p) => p.question), ['Which topic next year?']);
  assert.deepEqual(must(await w.annRepo.listOptions(w.eventId)).map((o) => o.label), ['Cloud', 'Data', 'People']);
  must(await w.admin.setStatus(poll.id, 'archived'));
  assert.deepEqual(must(await w.annRepo.list(w.eventId)), [], 'an archived poll disappears');
  assert.deepEqual(must(await w.annRepo.listOptions(w.eventId)), []);
  must(await w.admin.setStatus(poll.id, 'ended'));
  assert.equal(must(await w.annRepo.list(w.eventId)).length, 1, 'an ended one is visible again');
});

test('a person votes once; the same answer again is harmless, a different one is refused unless the poll allows changes', async () => {
  const w = await world();
  const { poll, options } = await w.publish();
  const [cloud, data] = options;
  const first = must(await w.annRepo.vote(poll.id, cloud.id));
  assert.equal(first.pollId, poll.id);
  assert.equal(first.id, poll.id);
  assert.deepEqual(must(await w.annRepo.vote(poll.id, cloud.id)), first, 'the same answer returns the same vote');
  assert.deepEqual(await w.annRepo.vote(poll.id, data.id), { ok: false, labelKey: 'polls.error.already_voted' });
  assert.deepEqual(must(await w.annRepo.listOwnVotes(w.eventId)).map((v) => v.optionId), [cloud.id]);
  assert.deepEqual(must(await w.bobRepo.listOwnVotes(w.eventId)), [], 'another attendee sees none of it');

  const changeable = await w.publish({ allowVoteChange: true, question: 'Changeable?' });
  must(await w.annRepo.vote(changeable.poll.id, changeable.options[0].id));
  const changed = must(await w.annRepo.vote(changeable.poll.id, changeable.options[1].id));
  assert.equal(changed.optionId, changeable.options[1].id);
  assert.equal((await sql`select count(*)::int as n from public.poll_votes where poll_id = ${changeable.poll.id}`)[0].n, 1);
});

test('votes are refused with a reason before the start, after the end, when ended, for drafts and archived polls, and for outsiders', async () => {
  const w = await world();
  const later = await w.publish({ startAt: '2999-01-01T00:00:00.000Z', question: 'Later' });
  const over = await w.publish({ endAt: '2020-01-01T00:00:00.000Z', question: 'Over' });
  const ended = await w.publish({ question: 'Ended' });
  must(await w.admin.setStatus(ended.poll.id, 'ended'));
  const draft = must(await w.admin.create(w.scope, { ...base, question: 'Draft' }, ['A', 'B']));
  const draftOptions = must(await w.admin.listOptions(w.eventId)).filter((o) => o.pollId === draft.id);
  const archived = await w.publish({ question: 'Archived' });
  must(await w.admin.setStatus(archived.poll.id, 'archived'));

  assert.deepEqual(await w.annRepo.vote(later.poll.id, later.options[0].id), { ok: false, labelKey: 'polls.error.not_open' });
  assert.deepEqual(await w.annRepo.vote(over.poll.id, over.options[0].id), { ok: false, labelKey: 'polls.error.closed' });
  assert.deepEqual(await w.annRepo.vote(ended.poll.id, ended.options[0].id), { ok: false, labelKey: 'polls.error.closed' });
  assert.deepEqual(await w.annRepo.vote(draft.id, draftOptions[0].id), { ok: false, labelKey: 'polls.error.not_found' });
  assert.deepEqual(await w.annRepo.vote(archived.poll.id, archived.options[0].id), { ok: false, labelKey: 'polls.error.not_found' });
  const open = await w.publish({ question: 'Open' });
  assert.deepEqual(await w.annRepo.vote(open.poll.id, later.options[0].id), { ok: false, labelKey: 'polls.error.not_counted' }, 'an answer of another poll');
  const other = await makeEvent();
  const outsider = new PollsRepository((await memberOf(other.orgId, other.eventId, ['attendee'])).supabase);
  assert.deepEqual(await outsider.vote(open.poll.id, open.options[0].id), { ok: false, labelKey: 'polls.error.not_found' });
  assert.deepEqual(must(await outsider.list(w.eventId)), []);
  assert.equal((await sql`select count(*)::int as n from public.poll_votes where event_id = ${w.eventId}`)[0].n, 0);
});

test('totals follow the results rule for attendees and are always available to organisers', async () => {
  const w = await world();
  const live = await w.publish({ resultsVisibility: 'always', question: 'Live' });
  const afterVote = await w.publish({ resultsVisibility: 'after_vote', question: 'After vote' });
  const afterClose = await w.publish({ resultsVisibility: 'after_close', question: 'After close' });
  const never = await w.publish({ resultsVisibility: 'never', question: 'Never' });
  must(await w.annRepo.vote(live.poll.id, live.options[0].id));
  must(await w.bobRepo.vote(live.poll.id, live.options[0].id));
  must(await w.annRepo.vote(live.poll.id, live.options[0].id));

  assert.deepEqual(must(await w.bobRepo.results(live.poll.id)).map((t) => t.votes), [2, 0, 0], 'always: counts in the organiser’s order, zero for unchosen answers');
  assert.deepEqual(await w.bobRepo.results(afterVote.poll.id), { ok: false, labelKey: 'polls.error.results_hidden' });
  must(await w.bobRepo.vote(afterVote.poll.id, afterVote.options[1].id));
  assert.deepEqual(must(await w.bobRepo.results(afterVote.poll.id)).map((t) => t.votes), [0, 1, 0], 'after the person has voted');
  assert.deepEqual(await w.annRepo.results(afterVote.poll.id), { ok: false, labelKey: 'polls.error.results_hidden' }, 'but not for someone who has not');
  assert.deepEqual(await w.annRepo.results(afterClose.poll.id), { ok: false, labelKey: 'polls.error.results_hidden' });
  must(await w.admin.setStatus(afterClose.poll.id, 'ended'));
  assert.equal(must(await w.annRepo.results(afterClose.poll.id)).length, 3, 'after the poll has ended');
  assert.deepEqual(await w.annRepo.results(never.poll.id), { ok: false, labelKey: 'polls.error.results_hidden' });
  must(await w.admin.setStatus(never.poll.id, 'ended'));
  assert.deepEqual(await w.annRepo.results(never.poll.id), { ok: false, labelKey: 'polls.error.results_hidden' }, 'never means never');
  assert.equal(must(await w.admin.results(never.poll.id)).length, 3, 'organisers always see totals');
  assert.deepEqual(must(await w.admin.results(live.poll.id)).map((t) => t.votes), [2, 0, 0]);
});

test('organisers cannot read votes; viewers, attendees and outsiders cannot write polls', async () => {
  const w = await world();
  const { poll, options } = await w.publish();
  must(await w.annRepo.vote(poll.id, options[0].id));
  assert.equal((await sql`select count(*)::int as n from public.poll_votes where poll_id = ${poll.id}`)[0].n, 1);
  assert.deepEqual(must(await new PollsRepository(w.editor.supabase).listOwnVotes(w.eventId)), [], 'an editor reads no votes');
  const viewer = new PollsRepository((await organiserAal2(w.orgId, w.eventId, ['organiser_viewer'])).supabase);
  assert.equal(must(await viewer.list(w.eventId)).length, 1);
  assert.deepEqual(await viewer.setStatus(poll.id, 'ended'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await viewer.create(w.scope, base, ['A', 'B']), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await w.annRepo.setStatus(poll.id, 'ended'), { ok: false, labelKey: 'content.error.not_allowed' });
  assert.deepEqual(await w.annRepo.remove(poll.id), { ok: false, labelKey: 'content.error.not_allowed' });
  const other = await makeEvent();
  const foreign = new PollsRepository((await organiserAal2(other.orgId, other.eventId, ['organiser_owner'])).supabase);
  assert.deepEqual(must(await foreign.list(w.eventId)), []);
  assert.deepEqual(await foreign.results(poll.id), { ok: false, labelKey: 'polls.error.not_found' });
  assert.deepEqual(await new PollsRepository(clientFor()).listOwnVotes(w.eventId), { ok: false, labelKey: 'content.error.not_allowed' });
});

test('answers are frozen after the first publish but their wording can be corrected; fewer than two answers cannot leave draft', async () => {
  const w = await world();
  const { poll, options } = await w.publish();
  assert.deepEqual(await w.admin.setOptions(poll, ['X', 'Y']), { ok: false, labelKey: 'polls.manage.error.save' });
  assert.equal(must(await w.admin.renameOption(options[0].id, 'Cloud computing')).label, 'Cloud computing');
  assert.deepEqual(must(await w.annRepo.listOptions(w.eventId)).map((o) => o.label), ['Cloud computing', 'Data', 'People']);
  must(await w.admin.setStatus(poll.id, 'draft'));
  assert.deepEqual(await w.admin.setOptions(poll, ['X', 'Y']), { ok: false, labelKey: 'polls.manage.error.save' }, 'still frozen after going back to draft');
  const thin = must(await w.admin.create(w.scope, base, ['A', 'B']));
  must(await w.admin.setOptions(thin, ['A', 'B', 'C']));
  assert.equal(must(await w.admin.listOptions(w.eventId)).filter((o) => o.pollId === thin.id).length, 3);
});

test('deleting a poll that has votes removes them with it', async () => {
  const w = await world();
  const { poll, options } = await w.publish();
  must(await w.annRepo.vote(poll.id, options[0].id));
  must(await w.admin.remove(poll.id));
  assert.equal((await sql`select count(*)::int as n from public.poll_votes where event_id = ${w.eventId}`)[0].n, 0);
  assert.equal((await sql`select count(*)::int as n from public.poll_options where event_id = ${w.eventId}`)[0].n, 0);
});
