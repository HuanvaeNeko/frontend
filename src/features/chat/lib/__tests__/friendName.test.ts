import { describe, expect, it } from 'vitest'
import { friendDisplayName } from '../friendName'

describe('friendDisplayName：备注 > 昵称 > id，空白视为未设', () => {
  it('三级回退', () => {
    expect(friendDisplayName({ friend_id: 'u1', friend_nickname: '昵称', friend_remark: '备注' })).toBe('备注')
    expect(friendDisplayName({ friend_id: 'u1', friend_nickname: '昵称', friend_remark: '   ' })).toBe('昵称')
    expect(friendDisplayName({ friend_id: 'u1', friend_nickname: null, friend_remark: null })).toBe('u1')
  })
})
