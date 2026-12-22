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

export function conversions(prices, batches, slip, wholeEx = false) {
  if (!Number.isSafeInteger(batches) || batches < 1 || !(slip >= 0 && slip < 1)) return [];
  return recipes.flatMap(r => {
    const a=prices[r.input], b=prices[r.output];
    if (![a?.exalted,b?.exalted].every(n => Number.isFinite(n) && n > 0)) return [];
    const amount = r.qty*batches;
    if (!Number.isSafeInteger(amount)) return [];
    const buy = a.exalted*r.qty*(1+slip), sale = b.exalted*(1-slip);
    const cost = wholeEx ? Math.ceil(buy*batches) : buy*batches;
    const proceeds = wholeEx ? Math.floor(sale*batches) : sale*batches;
    if (![cost,proceeds].every(Number.isFinite)) return [];
    const depth = a.volume1H > 0 && b.volume1H > 0 ? Math.min(a.volume1H/r.qty,b.volume1H) : null;
    const aligned = Number.isFinite(Date.parse(a.marketHour)) && a.marketHour === b.marketHour;
    const maxSets = aligned && Number.isFinite(depth) ? Math.min(Math.floor(a.volume1H/(10*r.qty)), Math.floor(b.volume1H/10)) : null;
    const qualified = maxSets != null && batches <= maxSets;
    // A small positive spread may require several sets to survive rounding.
    // Skip sizes whose spread cannot possibly pay out even one Exalted.
    let firstProfit = null;
    if (wholeEx && sale > buy && maxSets > 0) {
      for (let n = Math.max(1,Math.floor(1/(sale-buy))); n <= Math.min(maxSets,10000); n++) {
        if (Math.floor(sale*n) > Math.ceil(buy*n)) { firstProfit = n; break; }
      }
    }
    // Break-even quotes before slippage, changing one side at a time.
    const maxBuy = proceeds / (amount * (1+slip));
    const minSell = cost / (batches * (1-slip));
    return [{ ...r, cost, amount, proceeds, net:proceeds-cost, margin:proceeds/cost-1,
      maxBuy,minSell,maxSets,depth,qualified,firstProfit, hour:aligned ? a.marketHour : null }];
  }).sort((a,b) => b.net-a.net);
}
