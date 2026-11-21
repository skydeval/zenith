import {describe, expect, it} from 'vitest'

import {DEFAULT_SETTINGS, loadSettings, setSettings, settings} from './settings'

describe('Settings', () => {
  it('starts from the shared defaults', () => {
    loadSettings('did:plc:fresh')
    expect(settings.appearance.backdrop).toBe(DEFAULT_SETTINGS.appearance.backdrop)
    expect(settings.postingDefaults.startAs).toBe('public')
  })

  it('keeps each account’s settings apart, and keeps them across loads', () => {
    loadSettings('did:plc:a')
    setSettings('appearance', 'backdrop', 'skies.auto')
    setSettings('grain', true)
    loadSettings('did:plc:b')
    expect(settings.appearance.backdrop).toBe(DEFAULT_SETTINGS.appearance.backdrop)
    expect(settings.grain).toBe(false)
    loadSettings('did:plc:a')
    expect(settings.appearance.backdrop).toBe('skies.auto')
    expect(settings.grain).toBe(true)
  })

  it('fills fields missing from an older saved copy with defaults', () => {
    localStorage.setItem('horizon-solid:settings:did:plc:old', JSON.stringify({v: 1, appearance: {backdrop: 'pride.transfeminine'}}))
    loadSettings('did:plc:old')
    expect(settings.appearance.backdrop).toBe('pride.transfeminine')
    expect(settings.softness).toEqual(DEFAULT_SETTINGS.softness)
    expect(settings.postingDefaults.startAs).toBe('public')
    expect(settings.languages.postLanguage).toBe(DEFAULT_SETTINGS.languages.postLanguage)
    expect(settings.requireAltText).toBe(false)
    expect(settings.externalEmbeds).toEqual({})
  })

  it('keeps saved language choices and fills the rest', () => {
    localStorage.setItem('horizon-solid:settings:did:plc:langs', JSON.stringify({v: 1, languages: {contentLanguages: ['de']}}))
    loadSettings('did:plc:langs')
    expect(settings.languages.contentLanguages).toEqual(['de'])
    expect(settings.languages.primaryLanguage).toBe(DEFAULT_SETTINGS.languages.primaryLanguage)
  })

  it('never writes to a key outside its own prefix', () => {
    loadSettings('did:plc:c')
    setSettings('southern', true)
    for (let i = 0; i < localStorage.length; i++) {
      expect(localStorage.key(i)!.startsWith('horizon-solid:settings:')).toBe(true)
    }
  })
})
