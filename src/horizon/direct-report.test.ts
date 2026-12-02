import {describe, expect, it, vi} from 'vitest'

vi.mock('#/horizon/cairn/primary-labeler', () => ({cairnUrl: () => 'https://cairn.test'}))
vi.mock('#/lib/media/video/upload.shared', () => ({getServiceAuthToken: async () => 'token'}))

const {createDirectReport, DirectReportError} = await import('#/horizon/member-labelers/reports')

const KRYPHOCRON = {$type: 'com.atproto.repo.strongRef', uri: 'at://did:plc:aaaa/tools.kryphocron.feed.postPrivate/1', cid: 'bafy'} as const
const answer = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}})

async function failure(fetchImpl: () => Promise<Response>) {
  try {
    await createDirectReport({} as never, {labeler: 'did:plc:labeler', subject: KRYPHOCRON, reasonType: 'x'}, {fetchImpl: fetchImpl as never})
  } catch (e) {
    return e
  }
  throw new Error('expected a failure')
}

describe('direct reports cairn will not take directly', () => {
  it('marks the "only an Umbrae" answer, for the PDS route', async () => {
    const e = await failure(answer(400, {error: 'InvalidRequest', message: 'only an Umbrae post is reported to this labeler directly; report anything else through your PDS'}))
    expect(e).toBeInstanceOf(DirectReportError)
    expect((e as InstanceType<typeof DirectReportError>).notTakenDirectly).toBe(true)
  })

  it('does not mark any other refusal', async () => {
    for (const [status, body] of [
      [400, {error: 'InvalidRequest', message: 'labeler not available'}],
      [400, {error: 'InvalidRequest', message: 'reason is too long'}],
      [400, {error: 'SubjectOutOfScope', message: 'only an Umbrae thing'}],
      [503, {error: 'MembershipUnavailable', message: 'only an Umbrae'}],
    ] as const) {
      const e = await failure(answer(status, body))
      expect((e as InstanceType<typeof DirectReportError>).notTakenDirectly).toBe(false)
    }
  })

  it('marks "labeler not available" apart from other invalid requests', async () => {
    const out = await failure(answer(400, {error: 'InvalidRequest', message: 'labeler not available'}))
    expect((out as InstanceType<typeof DirectReportError>).labelerNotAvailable).toBe(true)
    const missing = await failure(answer(400, {error: 'InvalidRequest', message: 'subject record not found'}))
    expect((missing as InstanceType<typeof DirectReportError>).labelerNotAvailable).toBe(false)
    expect((missing as InstanceType<typeof DirectReportError>).notTakenDirectly).toBe(false)
  })

  it('keeps no part of the message', async () => {
    const e = await failure(answer(400, {error: 'InvalidRequest', message: 'only an Umbrae post is reported here'}))
    expect(String((e as Error).message)).not.toContain('Umbrae')
  })
})
