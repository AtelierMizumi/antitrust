import type { Decks } from './schema'

/**
 * Two card decks, each self-contained so a mode can swap one deck out.
 * `luck` swings a single player; `market` moves money around the table.
 */
export const defaultDecks: Decks = [
  {
    id: 'lottery',
    deck: 'luck',
    name: { vi: 'Trúng số', en: 'Lottery' },
    text: { vi: 'Trúng số. Nhận $100.', en: 'You win the lottery. Collect $100.' },
    effects: [{ kind: 'cash', amount: 100 }],
  },
  {
    id: 'tax-refund',
    deck: 'luck',
    name: { vi: 'Hoàn thuế', en: 'Tax refund' },
    text: { vi: 'Hoàn thuế. Nhận $20.', en: 'Tax refund. Collect $20.' },
    effects: [{ kind: 'cash', amount: 20 }],
  },
  {
    id: 'checkup',
    deck: 'luck',
    name: { vi: 'Khám sức khỏe', en: 'Check-up' },
    text: { vi: 'Khám sức khỏe. Trả $50.', en: 'Doctor bills. Pay $50.' },
    effects: [{ kind: 'cash', amount: -50 }],
  },
  {
    id: 'to-cat-linh',
    deck: 'luck',
    name: { vi: 'Đi ga Cát Linh', en: 'To Cat Linh' },
    text: {
      vi: 'Đi tới Ga Cát Linh. Nhận $200 nếu đi qua Xuất phát.',
      en: 'Advance to Cat Linh Station. Collect $200 if you pass Start.',
    },
    effects: [{ kind: 'moveTo', tile: 25, passGo: true }],
  },
  {
    id: 'to-start-l',
    deck: 'luck',
    name: { vi: 'Về xuất phát', en: 'Back to Start' },
    text: { vi: 'Đi tới Xuất phát. Nhận $200.', en: 'Advance to Start. Collect $200.' },
    effects: [{ kind: 'moveTo', tile: 0, passGo: true }],
  },
  {
    id: 'jailed-l',
    deck: 'luck',
    name: { vi: 'Bị bắt', en: 'Arrested' },
    text: { vi: 'Vào tù. Không qua Xuất phát.', en: 'Go directly to jail. Do not pass Start.' },
    effects: [{ kind: 'goToJail' }],
  },
  {
    id: 'jail-free',
    deck: 'luck',
    name: { vi: 'Thẻ ra tù', en: 'Get out free' },
    text: {
      vi: 'Thẻ ra tù. Giữ lại để dùng sau.',
      en: 'Get out of jail free. Keep this card for later.',
    },
    effects: [{ kind: 'jailCard' }],
  },
  {
    id: 'back-3',
    deck: 'luck',
    name: { vi: 'Lùi 3 ô', en: 'Back three' },
    text: { vi: 'Đi lùi 3 ô.', en: 'Go back three tiles.' },
    effects: [{ kind: 'moveBack', steps: 3 }],
  },
  {
    id: 'roadworks-l',
    deck: 'luck',
    name: { vi: 'Sửa đường', en: 'Roadworks' },
    text: {
      vi: 'Sửa đường trước cửa. Trả $25 mỗi nhà, $100 mỗi khách sạn.',
      en: 'Roadworks on your streets. Pay $25 per house, $100 per hotel.',
    },
    effects: [{ kind: 'repairs', house: 25, hotel: 100 }],
  },
  {
    id: 'birthday',
    deck: 'luck',
    name: { vi: 'Sinh nhật', en: 'Birthday' },
    text: {
      vi: 'Sinh nhật. Mỗi người tặng bạn $10.',
      en: "It's your birthday. Collect $10 from every player.",
    },
    effects: [{ kind: 'each', amount: 10 }],
  },

  {
    id: 'stocks-up',
    deck: 'market',
    name: { vi: 'Cổ phiếu tăng', en: 'Stocks up' },
    text: { vi: 'Cổ phiếu tăng. Nhận $50.', en: 'Your stocks rise. Collect $50.' },
    effects: [{ kind: 'cash', amount: 50 }],
  },
  {
    id: 'interest',
    deck: 'market',
    name: { vi: 'Lãi tiết kiệm', en: 'Interest' },
    text: { vi: 'Lãi tiết kiệm. Nhận $25.', en: 'Savings interest. Collect $25.' },
    effects: [{ kind: 'cash', amount: 25 }],
  },
  {
    id: 'audit',
    deck: 'market',
    name: { vi: 'Thanh tra', en: 'Audit' },
    text: { vi: 'Thanh tra thuế. Trả $30.', en: 'Tax audit. Pay $30.' },
    effects: [{ kind: 'cash', amount: -30 }],
  },
  {
    id: 'to-ha-dong',
    deck: 'market',
    name: { vi: 'Đi ga Hà Đông', en: 'To Ha Dong' },
    text: {
      vi: 'Đi tới Ga Hà Đông. Nhận $200 nếu đi qua Xuất phát.',
      en: 'Advance to Ha Dong Station. Collect $200 if you pass Start.',
    },
    effects: [{ kind: 'moveTo', tile: 35, passGo: true }],
  },
  {
    id: 'to-song-da',
    deck: 'market',
    name: { vi: 'Đi nước sông Đà', en: 'To Song Da Water' },
    text: { vi: 'Đi tới Nước sông Đà.', en: 'Advance to Song Da Water.' },
    effects: [{ kind: 'moveTo', tile: 28, passGo: true }],
  },
  {
    id: 'to-start-m',
    deck: 'market',
    name: { vi: 'Về xuất phát', en: 'Back to Start' },
    text: { vi: 'Đi tới Xuất phát. Nhận $200.', en: 'Advance to Start. Collect $200.' },
    effects: [{ kind: 'moveTo', tile: 0, passGo: true }],
  },
  {
    id: 'street-repair',
    deck: 'market',
    name: { vi: 'Lát lại vỉa hè', en: 'Pavement repairs' },
    text: {
      vi: 'Lát lại vỉa hè. Trả $40 mỗi nhà, $115 mỗi khách sạn.',
      en: 'Pavement repairs. Pay $40 per house, $115 per hotel.',
    },
    effects: [{ kind: 'repairs', house: 40, hotel: 115 }],
  },
  {
    id: 'valuation',
    deck: 'market',
    name: { vi: 'Phí thẩm định', en: 'Valuation fee' },
    text: { vi: 'Phí thẩm định bất động sản. Trả $25.', en: 'Property valuation fee. Pay $25.' },
    effects: [{ kind: 'cash', amount: -25 }],
  },
  {
    id: 'reunion',
    deck: 'market',
    name: { vi: 'Họp lớp', en: 'Reunion' },
    text: {
      vi: 'Họp lớp. Mỗi người tặng bạn $10.',
      en: 'Class reunion. Collect $10 from every player.',
    },
    effects: [{ kind: 'each', amount: 10 }],
  },
  {
    id: 'insurance',
    deck: 'market',
    name: { vi: 'Đóng bảo hiểm', en: 'Insurance' },
    text: { vi: 'Đóng phí bảo hiểm. Trả $50.', en: 'Insurance premium due. Pay $50.' },
    effects: [{ kind: 'cash', amount: -50 }],
  },
]

export const saigonDecks: Decks = defaultDecks.map((card) => {
  if (card.id === 'to-cat-linh') {
    return {
      ...card,
      id: 'to-bach-dang',
      name: { vi: 'Đi Bến Bạch Đằng', en: 'To Bach Dang Pier' },
      text: {
        vi: 'Đi tới Bến Bạch Đằng. Nhận $200 nếu đi qua Xuất phát.',
        en: 'Advance to Bach Dang Pier. Collect $200 if you pass Start.',
      },
      effects: [{ kind: 'moveTo', tile: 25, passGo: true }],
    }
  }
  if (card.id === 'to-ha-dong') {
    return {
      ...card,
      id: 'to-tan-son-nhat',
      name: { vi: 'Đi Tân Sơn Nhất', en: 'To Tan Son Nhat' },
      text: {
        vi: 'Đi tới Sân bay Tân Sơn Nhất. Nhận $200 nếu đi qua Xuất phát.',
        en: 'Advance to Tan Son Nhat Airport. Collect $200 if you pass Start.',
      },
      effects: [{ kind: 'moveTo', tile: 35, passGo: true }],
    }
  }
  if (card.id === 'to-song-da') {
    return {
      ...card,
      id: 'to-cap-nuoc-sg',
      name: { vi: 'Đi Cấp nước Sài Gòn', en: 'To Saigon Water' },
      text: {
        vi: 'Đi tới Cấp nước Sài Gòn.',
        en: 'Advance to Saigon Water.',
      },
      effects: [{ kind: 'moveTo', tile: 28, passGo: true }],
    }
  }
  return card
})

export const mini24Decks: Decks = defaultDecks.map((card) => {
  if (card.id === 'to-cat-linh') {
    return {
      ...card,
      id: 'to-cat-linh-mini',
      name: { vi: 'Đi ga Cát Linh', en: 'To Cat Linh' },
      text: {
        vi: 'Đi tới Ga Cát Linh. Nhận $200 nếu đi qua Xuất phát.',
        en: 'Advance to Cat Linh Station. Collect $200 if you pass Start.',
      },
      effects: [{ kind: 'moveTo', tile: 16, passGo: true }],
    }
  }
  if (card.id === 'to-ha-dong') {
    return {
      ...card,
      id: 'to-ga-hn-mini',
      name: { vi: 'Đi ga Hà Nội', en: 'To Hanoi Station' },
      text: {
        vi: 'Đi tới Ga Hà Nội. Nhận $200 nếu đi qua Xuất phát.',
        en: 'Advance to Hanoi Station. Collect $200 if you pass Start.',
      },
      effects: [{ kind: 'moveTo', tile: 5, passGo: true }],
    }
  }
  if (card.id === 'to-song-da') {
    return {
      ...card,
      id: 'to-cap-nuoc-mini',
      name: { vi: 'Đi Cấp nước', en: 'To Water Works' },
      text: {
        vi: 'Đi tới Cấp nước.',
        en: 'Advance to Water Works.',
      },
      effects: [{ kind: 'moveTo', tile: 17, passGo: true }],
    }
  }
  return card
})

export function getDecksForBoard(boardId: string): Decks {
  if (boardId === 'saigon') return saigonDecks
  if (boardId === 'mini-24') return mini24Decks
  return defaultDecks
}
