import { describe, expect, it } from 'vitest'
import { interpolate, nextLang, pickText, t } from './i18n'

describe('interpolate', () => {
  it('replaces named params', () => {
    expect(interpolate('Đến lượt {name}', { name: 'Lan' })).toBe('Đến lượt Lan')
  })

  it('replaces several params including money amounts', () => {
    expect(
      interpolate('{from} trả {to} {amount} tiền thuê', { from: 'A', to: 'B', amount: 40 }),
    ).toBe('A trả B 40 tiền thuê')
  })

  it('leaves unknown placeholders untouched', () => {
    expect(interpolate('chào {name} và {other}', { name: 'A' })).toBe('chào A và {other}')
  })
})

describe('t', () => {
  it('translates in both languages', () => {
    expect(t('vi', 'action.roll')).toBe('Gieo xúc xắc')
    expect(t('en', 'action.roll')).toBe('Roll dice')
  })

  it('interpolates params', () => {
    expect(t('vi', 'lobby.botName', { n: 2 })).toBe('Bot 2')
    expect(t('en', 'panel.tiles', { n: 4 })).toBe('4 tiles')
  })

  it('covers Living Tabletop environment, deed, history, and reaction labels', () => {
    expect(t('vi', 'env.parkDay')).toBe('Công viên Hồ Hoàn Kiếm')
    expect(t('en', 'env.parkDay')).toBe('Hoan Kiem Park')
    expect(t('vi', 'deed.rentLadder')).toBe('Bảng tiền thuê')
    expect(t('en', 'deed.rentLadder')).toBe('Rent schedule')
    expect(t('vi', 'history.open')).toBe('Nhật ký')
    expect(t('en', 'history.open')).toBe('History')
    expect(t('vi', 'reaction.jackpot')).toBe('Trúng hũ!')
    expect(t('en', 'reaction.jackpot')).toBe('Jackpot!')
    expect(t('vi', 'camera.follow')).toBe('Bám sự kiện')
    expect(t('en', 'camera.follow')).toBe('Follow')
    expect(t('vi', 'card.peelHint')).toBe('Kéo góc thẻ để nặn bài')
    expect(t('en', 'card.revealNow')).toBe('Reveal now')
    expect(t('vi', 'p2p.createRoom')).toBe('Tạo phòng')
    expect(t('en', 'p2p.copyInvite')).toBe('Copy invite link')
    expect(t('vi', 'reaction.wave')).toBe('Chào!')
    expect(t('en', 'reaction.gg')).toBe('GG!')
    expect(t('vi', 'chat.open')).toBe('Chat')
    expect(t('en', 'chat.quickTitle')).toBe('Quick chat')
    expect(t('vi', 'p2p.hostDisconnected')).toBe('Chủ bàn đã rời phòng hoặc mất kết nối.')
    expect(t('en', 'p2p.yourTurn')).toBe('Your turn!')
    expect(t('vi', 'gameover.waitHost')).toBe('Đang chờ chủ bàn mở ván mới…')
    expect(t('en', 'auction.progress', { done: 2, total: 4 })).toBe('Responses: 2/4')
    expect(t('vi', 'rules.open')).toBe('Luật')
    expect(t('en', 'rules.title')).toBe('Active rules')
    expect(t('vi', 'deed.rentBlockedByJail')).toBe('Chủ đất đang ở tù — miễn tiền thuê')
    expect(t('en', 'manage.r_mortgageDisabled')).toBe('Mortgaging is disabled in this match')
    expect(t('vi', 'gameover.reason_monopolyWin')).toBe('Chiến thắng bằng Độc quyền bộ màu!')
    expect(t('en', 'log.r_bonus')).toBe('snake eyes bonus')
    expect(t('vi', 'lobby.boardTitle')).toBe('Bản đồ')
    expect(t('en', 'gameover.award_rentMogul')).toBe('Rent Mogul')
    expect(t('vi', 'gameover.voteRematch')).toBe('Xin tái đấu')
    expect(t('vi', 'lobby.s_allowBuyout')).toBe('Cho phép mua lại đất')
    expect(t('en', 'action.buyout', { amount: '240' })).toBe('Buy out 240')
    expect(t('vi', 'deed.buyoutProtectedHotel')).toBe('Có khách sạn — miễn mua lại')
    expect(t('en', 'gameover.award_buyoutShark')).toBe('Buyout Shark')
  })
})

describe('pickText / nextLang', () => {
  it('picks the requested language from content strings', () => {
    expect(pickText({ vi: 'Xuất phát', en: 'Start' }, 'en')).toBe('Start')
    expect(pickText({ vi: 'Xuất phát', en: 'Start' }, 'vi')).toBe('Xuất phát')
  })

  it('toggles language', () => {
    expect(nextLang('vi')).toBe('en')
    expect(nextLang('en')).toBe('vi')
  })
})
