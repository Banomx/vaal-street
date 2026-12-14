// Deterministic outputs only. See https://poe2db.tw/us/Reforging_Bench
// and https://www.poe2wiki.net/wiki/Splinter.
const emotions = ["Diluted Liquid Ire","Diluted Liquid Guilt","Diluted Liquid Greed","Liquid Paranoia",
  "Liquid Envy","Liquid Disgust","Liquid Despair","Concentrated Liquid Fear","Concentrated Liquid Suffering","Concentrated Liquid Isolation"];
const essences = ["the Body","the Mind","Enhancement","Abrasion","Flames","Ice","Electricity","Ruin","Battle",
  "Sorcery","Haste","the Infinite","Seeking","Insulation","Thawing","Grounding","Alacrity","Opulence","Command"];
const chain = (type,names) => names.slice(1).map((output,i) => ({ type, input:names[i], qty:3, output }));
export const recipes = [
  { type:"Splinters", input:"Simulacrum Splinter", qty:300, output:"Simulacrum" },
  { type:"Splinters", input:"Breach Splinter", qty:300, output:"Breachstone", step:"Revelatory Wombgift → Genesis Tree" },
  ...[["Transmutation Shard","Orb of Transmutation"],["Regal Shard","Regal Orb"],
    ["Chance Shard","Orb of Chance"],["Artificer's Shard","Artificer's Orb"]]
    .map(([input,output]) => ({ type:"Shards", input, output, qty:10 })),
  ...chain("Emotions",emotions),
  ...essences.flatMap(name => chain("Essences",["Lesser ","","Greater "].map(tier => tier + "Essence of " + name))),
];

export function conversions(prices, batches, slip) {
  if (!Number.isSafeInteger(batches) || batches < 1 || !(slip >= 0 && slip < 1)) return [];
  return recipes.flatMap(r => {
    const a=prices[r.input], b=prices[r.output];
    if (!(a?.exalted > 0 && b?.exalted > 0)) return [];
    const amount = r.qty*batches;
    const cost = a.exalted*amount*(1+slip), proceeds=b.exalted*batches*(1-slip);
    const depth = a.volume1H > 0 && b.volume1H > 0 ? Math.min(a.volume1H/r.qty,b.volume1H) : null;
    const aligned = a.marketHour && a.marketHour === b.marketHour;
    const qualified = !!aligned && depth != null && batches <= depth*.1;
    return [{ ...r, cost, amount, proceeds, net:proceeds-cost, margin:proceeds/cost-1,
      depth,qualified, hour:aligned ? a.marketHour : null }];
  }).sort((a,b) => b.net-a.net);
}
