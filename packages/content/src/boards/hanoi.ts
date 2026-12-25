import type { Board, Tile } from '../schema'

/**
 * Default 40-tile board. Names are original (Hà Nội streets by district) and the
 * numbers follow the classic property-trading ladder so the economy feels familiar.
 */
const corner = (name: { vi: string; en: string }): Tile => ({ kind: 'parking', name })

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
  price: 200,
  rent: [25, 50, 100, 200],
})

const luck = { kind: 'event', deck: 'luck', name: { vi: 'Vận may', en: 'Luck' } } as const
const market = { kind: 'event', deck: 'market', name: { vi: 'Thị trường', en: 'Market' } } as const

export const hanoiBoard: Board = {
  id: 'hanoi',
  name: { vi: 'Hà Nội', en: 'Hanoi' },
  groups: {
    'old-quarter': {
      name: { vi: 'Phố Cổ', en: 'Old Quarter' },
      color: '#8B5A3C',
      type: 'property',
    },
    'hoan-kiem': {
      name: { vi: 'Hoàn Kiếm', en: 'Hoan Kiem' },
      color: '#8FD3E8',
      type: 'property',
    },
    'tay-ho': { name: { vi: 'Tây Hồ', en: 'Tay Ho' }, color: '#E85D9E', type: 'property' },
    'ba-dinh': { name: { vi: 'Ba Đình', en: 'Ba Dinh' }, color: '#F08A3C', type: 'property' },
    'hai-ba-trung': {
      name: { vi: 'Hai Bà Trưng', en: 'Hai Ba Trung' },
      color: '#D8402F',
      type: 'property',
    },
    'dong-da': { name: { vi: 'Đống Đa', en: 'Dong Da' }, color: '#F2C230', type: 'property' },
    'thanh-xuan': {
      name: { vi: 'Thanh Xuân', en: 'Thanh Xuan' },
      color: '#2E9E5B',
      type: 'property',
    },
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
    street('old-quarter', { vi: 'Hàng Mã', en: 'Hang Ma' }, 60, 50, [2, 10, 30, 90, 160, 250]),
    luck,
    street('old-quarter', { vi: 'Hàng Đào', en: 'Hang Dao' }, 60, 50, [4, 20, 60, 180, 320, 450]),
    { kind: 'tax', name: { vi: 'Thuế thu nhập', en: 'Income tax' }, amount: 200 },
    rail({ vi: 'Ga Mỹ Đình', en: 'My Dinh Station' }),
    street('hoan-kiem', { vi: 'Hàng Bông', en: 'Hang Bong' }, 100, 50, [6, 30, 90, 270, 400, 550]),
    market,
    street('hoan-kiem', { vi: 'Hàng Gà', en: 'Hang Ga' }, 100, 50, [6, 30, 90, 270, 400, 550]),
    street(
      'hoan-kiem',
      { vi: 'Lương Ngọc Quyến', en: 'Luong Ngoc Quyen' },
      120,
      50,
      [8, 40, 100, 300, 450, 600],
    ),
    { kind: 'jail', name: { vi: 'Trại giam', en: 'Jail' } },
    street(
      'tay-ho',
      { vi: 'Tô Ngọc Vân', en: 'To Ngoc Van' },
      140,
      100,
      [10, 50, 150, 450, 625, 750],
    ),
    {
      kind: 'utility',
      group: 'utility',
      name: { vi: 'Điện Phả Lại', en: 'Pha Lai Power' },
      price: 150,
    },
    street('tay-ho', { vi: 'Xuân Diệu', en: 'Xuan Dieu' }, 140, 100, [10, 50, 150, 450, 625, 750]),
    street('tay-ho', { vi: 'Quảng An', en: 'Quang An' }, 160, 100, [12, 60, 180, 500, 700, 900]),
    rail({ vi: 'Ga Long Biên', en: 'Long Bien Station' }),
    street('ba-dinh', { vi: 'Kim Mã', en: 'Kim Ma' }, 180, 100, [14, 70, 200, 550, 750, 950]),
    market,
    street('ba-dinh', { vi: 'Liễu Giai', en: 'Lieu Giai' }, 180, 100, [14, 70, 200, 550, 750, 950]),
    street('ba-dinh', { vi: 'Giảng Võ', en: 'Giang Vo' }, 200, 100, [16, 80, 220, 600, 800, 1000]),
    corner({ vi: 'Công viên Thống Nhất', en: 'Thong Nhat Park' }),
    street(
      'hai-ba-trung',
      { vi: 'Bà Triệu', en: 'Ba Trieu' },
      220,
      150,
      [18, 90, 250, 700, 875, 1050],
    ),
    luck,
    street(
      'hai-ba-trung',
      { vi: 'Phố Huế', en: 'Pho Hue' },
      220,
      150,
      [18, 90, 250, 700, 875, 1050],
    ),
    street(
      'hai-ba-trung',
      { vi: 'Trần Khát Chân', en: 'Tran Khat Chan' },
      240,
      150,
      [20, 100, 300, 750, 925, 1100],
    ),
    rail({ vi: 'Ga Cát Linh', en: 'Cat Linh Station' }),
    street('dong-da', { vi: 'Thái Hà', en: 'Thai Ha' }, 260, 150, [22, 110, 330, 800, 975, 1150]),
    street('dong-da', { vi: 'Chùa Bộc', en: 'Chua Boc' }, 260, 150, [22, 110, 330, 800, 975, 1150]),
    {
      kind: 'utility',
      group: 'utility',
      name: { vi: 'Nước sông Đà', en: 'Song Da Water' },
      price: 150,
    },
    street('dong-da', { vi: 'Xã Đàn', en: 'Xa Dan' }, 280, 150, [24, 120, 360, 850, 1025, 1200]),
    { kind: 'goToJail', name: { vi: 'Vào tù', en: 'Go to jail' } },
    street(
      'thanh-xuan',
      { vi: 'Nguyễn Trãi', en: 'Nguyen Trai' },
      300,
      200,
      [26, 130, 390, 900, 1100, 1275],
    ),
    street(
      'thanh-xuan',
      { vi: 'Khương Đình', en: 'Khuong Dinh' },
      300,
      200,
      [26, 130, 390, 900, 1100, 1275],
    ),
    market,
    street(
      'thanh-xuan',
      { vi: 'Vũ Tông Phan', en: 'Vu Tong Phan' },
      320,
      200,
      [28, 150, 450, 1000, 1200, 1400],
    ),
    rail({ vi: 'Ga Hà Đông', en: 'Ha Dong Station' }),
    luck,
    street(
      'cau-giay',
      { vi: 'Phạm Hùng', en: 'Pham Hung' },
      350,
      200,
      [35, 175, 500, 1100, 1300, 1500],
    ),
    { kind: 'tax', name: { vi: 'Thuế xa xỉ', en: 'Luxury tax' }, amount: 100 },
    street(
      'cau-giay',
      { vi: 'Khuất Duy Tiến', en: 'Khuat Duy Tien' },
      400,
      200,
      [50, 200, 600, 1400, 1700, 2000],
    ),
  ],
}
