import {describe, expect, it} from 'vitest'

import {recordSnapshotText, subjectStatusLabels} from './mod-inbox-labels'

describe('subjectStatusLabels', () => {
  it('says nothing when all is as it was', () => {
    expect(subjectStatusLabels(undefined, undefined)).toEqual([])
    expect(subjectStatusLabels({hosting: 'active', enforcement: 'none'}, {takendown: false})).toEqual([])
  })
  it('names a takedown once, from the service or the host', () => {
    expect(subjectStatusLabels({hosting: 'takendown', enforcement: 'takendown'})).toEqual(['Account taken down'])
  })
  it('names hosting and record states together', () => {
    expect(subjectStatusLabels({hosting: 'deactivated', enforcement: 'suspended'}, {takendown: true, deleted: true})).toEqual([
      'Account suspended',
      'Account deactivated',
      'Content taken down by moderation',
      'Content deleted',
    ])
  })
})

describe('recordSnapshotText', () => {
  const post = 'at://did:plc:abc/app.bsky.feed.post/1'
  it('gives a post its text', () => {
    expect(recordSnapshotText(post, {$type: 'app.bsky.feed.post', text: 'hello'})).toEqual({text: 'hello'})
  })
  it('gives a list its name and description', () => {
    expect(recordSnapshotText('at://did:plc:abc/app.bsky.graph.list/1', {name: 'L', description: 'd'})).toEqual({title: 'L', text: 'd'})
  })
  it('gives nothing for empty or unknown records', () => {
    expect(recordSnapshotText(post, {text: '  '})).toBeUndefined()
    expect(recordSnapshotText(post, undefined)).toBeUndefined()
    expect(recordSnapshotText('at://did:plc:abc/app.example.thing/1', {text: 'x'})).toBeUndefined()
  })
})
