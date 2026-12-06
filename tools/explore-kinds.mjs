// The kinds of place that count as "famous places" in Explore, and how the app groups them.
// [Wikidata class, label shown on the card, group]. The row format stores the position in this list, so only ever append.

export const KINDS = [
  ['Q34038', 'Waterfall', 'nature'], ['Q8502', 'Mountain', 'nature'], ['Q54050', 'Hill', 'nature'],
  ['Q57821', 'Fortification', 'history'], ['Q23413', 'Castle', 'history'], ['Q1785071', 'Fort', 'history'],
  ['Q842402', 'Hindu temple', 'spiritual'], ['Q44539', 'Temple', 'spiritual'], ['Q16970', 'Church', 'spiritual'],
  ['Q32815', 'Mosque', 'spiritual'], ['Q160742', 'Abbey', 'spiritual'], ['Q44613', 'Monastery', 'spiritual'],
  ['Q23397', 'Lake', 'nature'], ['Q131681', 'Reservoir', 'nature'], ['Q12323', 'Dam', 'nature'],
  ['Q46169', 'National park', 'nature'], ['Q473972', 'Protected area', 'nature'], ['Q33506', 'Museum', 'culture'],
  ['Q839954', 'Archaeological site', 'history'], ['Q570116', 'Attraction', 'culture'], ['Q4989906', 'Monument', 'history'],
  ['Q35509', 'Cave', 'nature'], ['Q1107656', 'Garden', 'nature'], ['Q22698', 'Park', 'nature'],
  ['Q2416723', 'Theme park', 'culture'], ['Q194195', 'Amusement park', 'culture'], ['Q40080', 'Beach', 'nature'],
  ['Q207326', 'Summit', 'nature'], ['Q150784', 'Canyon', 'nature'], ['Q39816', 'Valley', 'nature'],
  ['Q177380', 'Hot spring', 'nature'], ['Q2319498', 'Landmark', 'history'],
  // added for Explore: the famous things the day-out list leaves out
  ['Q9259', 'World Heritage Site', 'history'], ['Q12518', 'Tower', 'culture'], ['Q12280', 'Bridge', 'culture'],
  ['Q16560', 'Palace', 'history'], ['Q174782', 'Square', 'culture'], ['Q23442', 'Island', 'nature'],
  ['Q2977', 'Cathedral', 'spiritual'], ['Q8072', 'Volcano', 'nature'], ['Q35666', 'Glacier', 'nature'],
  ['Q8514', 'Desert', 'nature'], ['Q39715', 'Lighthouse', 'culture'], ['Q179700', 'Statue', 'culture'],
  ['Q109607', 'Ruins', 'history'], ['Q12516', 'Pyramid', 'history'], ['Q483110', 'Stadium', 'culture'],
  ['Q43501', 'Zoo', 'culture'], ['Q2281788', 'Aquarium', 'culture'], ['Q1081138', 'Historic site', 'history'],
  ['Q11303', 'Skyscraper', 'culture'], ['Q39594', 'Bay', 'nature'], ['Q5393308', 'Buddhist temple', 'spiritual'],
  ['Q697295', 'Shrine', 'spiritual'], ['Q179049', 'Nature reserve', 'nature'], ['Q34627', 'Synagogue', 'spiritual'],
];

export const CLASS_IDS = KINDS.map(k => k[0]);
export const GROUPS = [['nature', 'Nature'], ['history', 'History'], ['spiritual', 'Spiritual'], ['culture', 'Culture & fun']];

// When a place has several classes, the specific one is used for its label, not these catch-alls.
const GENERIC = new Set(['Q570116', 'Q2319498', 'Q4989906', 'Q9259', 'Q1081138', 'Q839954']);
export function pickKind(classIds) {
  const ids = [...new Set(classIds)].filter(c => CLASS_IDS.includes(c));
  const specific = ids.find(c => !GENERIC.has(c));
  return CLASS_IDS.indexOf(specific || ids[0]);
}
