import type { Board, Tile } from '../schema'

const street = (
  group: string,
  name: { vi: string; en: string },
  price: number,
  houseCost: number,
  rent: number[],
): Tile => ({
  kind: 'property',
  group,
  name,
  price,
  houseCost,
  rent: [rent[0] ?? 0, rent[1] ?? 0, rent[2] ?? 0, rent[3] ?? 0, rent[4] ?? 0, rent[5] ?? 0],
})

const rail = (name: { vi: string; en: string }): Tile => ({
  kind: 'rail',
  group: 'rail',
  name,
  price: 180,
  rent: [30, 75, 120, 180],
})

const luck = { kind: 'event', deck: 'luck', name: { vi: 'Vận may', en: 'Luck' } } as const
const market = { kind: 'event', deck: 'market', name: { vi: 'Thị trường', en: 'Market' } } as const

/** Compact 24-tile board built for fast 10-minute matches with 2-tile monopolies. */
export const mini24Board: Board = {
  id: 'mini-24',
  name: { vi: 'Phố Cổ Mini', en: 'Mini Express' },
  groups: {
    'old-quarter': {
      name: { vi: 'Phố Cổ', en: 'Old Quarter' },
      color: '#8B5A3C',
      type: 'property',
    },
    'hoan-kiem': {
      name: { vi: 'Hoàn Kiếm', en: 'Hoan Kiem' },
      color: '#7CCAE3',
      type: 'property',
    },
    'tay-ho': { name: { vi: 'Tây Hồ', en: 'Tay Ho' }, color: '#E85D9E', type: 'property' },
    'ba-dinh': { name: { vi: 'Ba Đình', en: 'Ba Dinh' }, color: '#F08A3C', type: 'property' },
    'dong-da': { name: { vi: 'Đống Đa', en: 'Dong Da' }, color: '#2E9E5B', type: 'property' },
    'cau-giay': { name: { vi: 'Cầu Giấy', en: 'Cau Giay' }, color: '#2B4C9B', type: 'property' },
    rail: { name: { vi: 'Metro', en: 'Metro' }, color: '#3A3A3A', type: 'rail' },
    utility: {
      name: { vi: 'Hạ tầng', en: 'Infrastructure' },
      color: '#C9C2B4',
      type: 'utility',
    },
  },
  tiles: [
    { kind: 'start', name: { vi: 'Xuất phát', en: 'Start' } },
    street('old-quarter', { vi: 'Hàng Mã', en: 'Hang Ma' }, 60, 50, [4, 20, 60, 160, 280, 420]),
    luck,
    street('old-quarter', { vi: 'Hàng Đào', en: 'Hang Dao' }, 80, 50, [6, 30, 80, 200, 340, 480]),
    { kind: 'tax', name: { vi: 'Thuế thu nhập', en: 'Income tax' }, amount: 150 },
    rail({ vi: 'Ga Hà Nội', en: 'Hanoi Station' }),
    { kind: 'jail', name: { vi: 'Trại giam', en: 'Jail' } },
    street(
      'hoan-kiem',
      { vi: 'Tràng Tiền', en: 'Trang Tien' },
      120,
      75,
      [10, 45, 120, 300, 460, 620],
    ),
    street(
      'hoan-kiem',
      { vi: 'Hàng Bông', en: 'Hang Bong' },
      140,
      75,
      [12, 55, 150, 350, 520, 700],
    ),
    {
      kind: 'utility',
      group: 'utility',
      name: { vi: 'Điện lực', en: 'Power Grid' },
      price: 140,
    },
    street('tay-ho', { vi: 'Xuân Diệu', en: 'Xuan Dieu' }, 160, 100, [14, 65, 180, 420, 600, 780]),
    street('tay-ho', { vi: 'Quảng An', en: 'Quang An' }, 180, 100, [16, 75, 200, 460, 650, 850]),
    { kind: 'parking', name: { vi: 'Hồ Gươm', en: 'Hoan Kiem Lake' } },
    street('ba-dinh', { vi: 'Kim Mã', en: 'Kim Ma' }, 220, 125, [20, 95, 260, 600, 800, 1000]),
    market,
    street('ba-dinh', { vi: 'Giảng Võ', en: 'Giang Vo' }, 240, 125, [22, 110, 290, 660, 860, 1080]),
    rail({ vi: 'Ga Cát Linh', en: 'Cat Linh Station' }),
    {
      kind: 'utility',
      group: 'utility',
      name: { vi: 'Cấp nước', en: 'Water Works' },
      price: 140,
    },
    { kind: 'goToJail', name: { vi: 'Vào tù', en: 'Go to jail' } },
    street('dong-da', { vi: 'Thái Hà', en: 'Thai Ha' }, 280, 150, [26, 130, 360, 800, 1020, 1240]),
    street('dong-da', { vi: 'Xã Đàn', en: 'Xa Dan' }, 300, 150, [28, 145, 400, 860, 1100, 1340]),
    { kind: 'tax', name: { vi: 'Thuế xa xỉ', en: 'Luxury tax' }, amount: 100 },
    street(
      'cau-giay',
      { vi: 'Hồ Tây', en: 'West Lake' },
      350,
      200,
      [35, 175, 480, 1050, 1280, 1520],
    ),
    street(
      'cau-giay',
      { vi: 'Phố Cổ Vàng', en: 'Golden Quarter' },
      400,
      200,
      [50, 200, 580, 1300, 1600, 1900],
    ),
  ],
}
