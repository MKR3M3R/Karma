import { describe, it, expect } from 'vitest'
import { csvRows } from './csv-rows.js'

describe('csvRows', () => {
  it('reads quoted fields, doubled quotes, embedded commas and newlines, BOM and CRLF', () => {
    expect(csvRows('﻿a,b\r\n"x, y","say ""hi"""\r\n"two\nlines",z')).toEqual([['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', 'z']])
  })
  it('picks the delimiter from the header line', () => {
    expect(csvRows('a;b\n1,5;2')).toEqual([['a', 'b'], ['1,5', '2']])
    expect(csvRows('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('skips empty rows', () => { expect(csvRows('a,b\n\n,\n1,2\n')).toEqual([['a', 'b'], ['1', '2']]) })
})
