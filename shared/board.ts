export type SquareKind =
  | 'start'
  | 'city'
  | 'transport'
  | 'utility'
  | 'tax'
  | 'chance'
  | 'community'
  | 'jail'
  | 'rest'
  | 'gotojail';

export type Group =
  | 'brown'
  | 'lightblue'
  | 'pink'
  | 'orange'
  | 'red'
  | 'yellow'
  | 'green'
  | 'darkblue';

export interface Square {
  id: number;
  name: string;
  kind: SquareKind;
  group?: Group;
  price?: number;
  houseCost?: number;
  tax?: number;
}

/** Short labels for small screens, by square id. */
export const SHORT_NAMES = ["GO", "AGR", "COM", "JAI", "TAX", "RAIL", "KOC", "CHN", "GOA", "JAIL", "BHO", "PWR", "IND", "LKO", "BUS", "PUN", "COM", "AMD", "REST", "CHD", "CHN", "HYD", "KOL", "AIR", "CHE", "WTR", "BLR", "TO JAIL", "NAG", "SUR", "SHIP", "VIZ", "DEL", "TAX", "GGN", "MUM"];

export const GROUP_COLORS: Record<Group, string> = {
  brown: '#9A5B2E',
  lightblue: '#46B9F0',
  pink: '#F0509B',
  orange: '#FF8A1F',
  red: '#E5322D',
  yellow: '#FFD21F',
  green: '#22B26B',
  darkblue: '#2B36B8',
};

const city = (id: number, name: string, group: Group, price: number, houseCost: number): Square => ({
  id,
  name,
  kind: 'city',
  group,
  price,
  houseCost,
});

export const BOARD: Square[] = [
  { id: 0, name: 'Start', kind: 'start' },
  city(1, 'Agra', 'brown', 60, 50),
  { id: 2, name: 'Community', kind: 'community' },
  city(3, 'Jaipur', 'brown', 60, 50),
  { id: 4, name: 'Income Tax', kind: 'tax', tax: 200 },
  { id: 5, name: 'Railways', kind: 'transport', price: 200 },
  city(6, 'Kochi', 'lightblue', 100, 50),
  { id: 7, name: 'Chance', kind: 'chance' },
  city(8, 'Goa', 'lightblue', 120, 50),
  { id: 9, name: 'Jail', kind: 'jail' },
  city(10, 'Bhopal', 'pink', 140, 100),
  { id: 11, name: 'Power House', kind: 'utility', price: 150 },
  city(12, 'Indore', 'pink', 140, 100),
  city(13, 'Lucknow', 'pink', 160, 100),
  { id: 14, name: 'Bus Service', kind: 'transport', price: 200 },
  city(15, 'Pune', 'orange', 180, 100),
  { id: 16, name: 'Community', kind: 'community' },
  city(17, 'Ahmedabad', 'orange', 200, 100),
  { id: 18, name: 'Rest House', kind: 'rest' },
  city(19, 'Chandigarh', 'red', 220, 150),
  { id: 20, name: 'Chance', kind: 'chance' },
  city(21, 'Hyderabad', 'red', 220, 150),
  city(22, 'Kolkata', 'red', 240, 150),
  { id: 23, name: 'Airways', kind: 'transport', price: 200 },
  city(24, 'Chennai', 'yellow', 260, 150),
  { id: 25, name: 'Water Works', kind: 'utility', price: 150 },
  city(26, 'Bengaluru', 'yellow', 280, 150),
  { id: 27, name: 'Go To Jail', kind: 'gotojail' },
  city(28, 'Nagpur', 'green', 300, 200),
  city(29, 'Surat', 'green', 300, 200),
  { id: 30, name: 'Shipping Lines', kind: 'transport', price: 200 },
  city(31, 'Visakhapatnam', 'green', 320, 200),
  city(32, 'Delhi', 'darkblue', 350, 200),
  { id: 33, name: 'Luxury Tax', kind: 'tax', tax: 100 },
  city(34, 'Gurugram', 'darkblue', 380, 200),
  city(35, 'Mumbai', 'darkblue', 400, 200),
];

export const BOARD_SIZE = BOARD.length; // 36
export const JAIL_POS = 9;
export const START_MONEY = 1500;
export const PASS_START = 200;
export const JAIL_FINE = 50;
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;

/** Rent multiplier on base rent (10% of price) for 0-4 houses and a hotel (5). */
export const HOUSE_MULTIPLIER = [1, 5, 15, 35, 45, 55];

export const isOwnable = (s: Square) => s.kind === 'city' || s.kind === 'transport' || s.kind === 'utility';

export const groupMembers = (g: Group) => BOARD.filter((s) => s.group === g).map((s) => s.id);

export const baseRent = (s: Square) => Math.round((s.price ?? 0) / 10);

export type CardEffect =
  | { type: 'advance'; to: number }
  | { type: 'nearestTransport' }
  | { type: 'back'; steps: number }
  | { type: 'jail' }
  | { type: 'jailCard' }
  | { type: 'money'; amount: number } // positive = collect, negative = pay bank
  | { type: 'eachPlayer'; amount: number } // positive = collect from each, negative = pay each
  | { type: 'repairs'; perHouse: number; perHotel: number };

export interface Card {
  text: string;
  effect: CardEffect;
}

export const CHANCE: Card[] = [
  { text: 'Advance to Start, collect ₹200', effect: { type: 'advance', to: 0 } },
  { text: 'Advance to Mumbai', effect: { type: 'advance', to: 35 } },
  { text: 'Advance to Kolkata; collect ₹200 if you pass Start', effect: { type: 'advance', to: 22 } },
  { text: 'Go to the nearest transport square and pay double rent if owned', effect: { type: 'nearestTransport' } },
  { text: 'Go back 3 squares', effect: { type: 'back', steps: 3 } },
  { text: 'Go To Jail', effect: { type: 'jail' } },
  { text: 'Get Out of Jail free', effect: { type: 'jailCard' } },
  { text: 'Speeding fine, pay ₹15', effect: { type: 'money', amount: -15 } },
  { text: 'Business profit, collect ₹150', effect: { type: 'money', amount: 150 } },
  { text: 'Elected chairperson, pay each player ₹50', effect: { type: 'eachPlayer', amount: -50 } },
];

export const COMMUNITY: Card[] = [
  { text: 'Bank error in your favour, collect ₹200', effect: { type: 'money', amount: 200 } },
  { text: "Doctor's fee, pay ₹50", effect: { type: 'money', amount: -50 } },
  { text: 'Festival bonus, collect ₹100', effect: { type: 'money', amount: 100 } },
  { text: 'Pay school fees of ₹100', effect: { type: 'money', amount: -100 } },
  { text: 'Income tax refund, collect ₹20', effect: { type: 'money', amount: 20 } },
  { text: 'Go To Jail', effect: { type: 'jail' } },
  { text: 'Get Out of Jail free', effect: { type: 'jailCard' } },
  { text: "It's your birthday, collect ₹10 from each player", effect: { type: 'eachPlayer', amount: 10 } },
  { text: 'Property repairs: pay ₹25 per house and ₹100 per hotel', effect: { type: 'repairs', perHouse: 25, perHotel: 100 } },
  { text: 'Sold shares, collect ₹50', effect: { type: 'money', amount: 50 } },
];

/** Each player piece is a colour and a shape, so it can be told apart without relying on colour alone. */
export const TOKEN_COLORS = ['#FF5B3A', '#12B5B0', '#8B4DF0', '#FFB020', '#3CC25A', '#FF6FB5'];
export const TOKEN_NAMES = ['Disc', 'Block', 'Gem', 'Peak', 'Hex', 'Star'];
/** Index of a piece's shape (0-5) from its colour. */
export const tokenShape = (color: string) => Math.max(0, TOKEN_COLORS.indexOf(color));
