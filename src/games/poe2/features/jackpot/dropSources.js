import { BOSSES } from "../bosses/bossData.js";

const wiki = name => "https://www.poe2wiki.net/wiki/" + encodeURIComponent(name.replaceAll(" ", "_"));
const lineage = "https://poe2db.tw/us/Lineage_Supports";
const gemGuide = "https://mobalytics.gg/poe-2/guides/lineage-support-gems";

// A price or a boss EV line alone doesn't prove an item can be farmed.
// Keep conditional runs separate from normal kills, even for the same boss.
function boss(id, how, rewards, options = {}) {
  const fight = BOSSES.find(b => b.id === id);
  return {
    bossId: id, mechanic: fight.groupTags?.[0] || fight.group, target: fight.name,
    location: fight.location, source: fight.sourceUrl, how, rewards, ...options,
  };
}

export const TARGETS = [
  // Show the Atlas location first for gems that can also drop in Trials.
  boss("derelict-mansion", "Follow the spinning wisps to a nearby map and activate the Draiocht Hengestone. Repeat wherever the wisps move until the mist clears, then defeat Varloch and Avelyne.",
    { Lineage: ["Rigwald's Ferocity", "Ailith's Chimes", "Einhar's Beastrite"] },
    { anomaly: "Mansion in the Mists", biome: "Swamp, Grass or Forest" }),
  boss("sealed-vault", "Look for the blood storm. Activate the Vessel of Estazunti in a connected map to open the vault, then defeat Ytzara and Maztli.",
    { Lineage: ["Atalui's Bloodletting", "Xibaqua's Rending", "Paquate's Pact", "Atziri's Allure"] },
    { anomaly: "Estazunti’s Vault", biome: "Mountain" }),
  boss("sacred-reservoir", "Follow the three tethers from the sandstorm. Activate a Temporal Tether in each linked map’s boss arena, then enter the reservoir and defeat Zahmir.",
    { Lineage: ["Khatal's Rejuvenation", "Garukhan's Resolve", "Varashta's Blessing", "Zarokh's Refrain"] },
    { anomaly: "Temporal Sandstorm", biome: "Desert" }),
  boss("jade-isles", "Run maps beside the whirlpool until you find the Karui Beacon after completing a map. Activate it to reveal the islands, then defeat Manoki.",
    { Lineage: ["Rakiata's Flow", "Kaom's Madness", "Tawhoa's Tending", "Tasalio's Rhythm"] },
    { anomaly: "Eye of the Storm", biome: "Water" }),
  boss("zarokh", "Start a level 80+ Trial of the Sekhemas with The Last Flame on the altar. Defeat Zarokh without losing your single point of Honour. The relic is consumed on use.",
    { Unique: ["Temporalis"] },
    { condition: "No-hit · The Last Flame", requires: ["The Last Flame"], source: wiki("Temporalis") }),
  boss("zarokh", "Use a four-floor Djinn Barya. Finish the last floor and defeat Zarokh for a chance at the relic or a Lineage gem.",
    { Relic: ["The Last Flame"], Lineage: ["Zarokh's Revolt", "Varashta's Blessing", "Zarokh's Refrain"] }),
  boss("zarokh", "Run the Trial of the Sekhemas with The Desperate Alliance on the altar. The key can drop when you defeat Zarokh on that challenge run.",
    { Key: ["Zarokh's Reliquary Key: Against the Darkness"] },
    { condition: "The Desperate Alliance", requires: ["The Desperate Alliance"], source: wiki("Zarokh's Reliquary Key: Against the Darkness") }),
  boss("trialmaster", "Complete the Trial of Chaos and use the three Fates to enter the Trialmaster’s arena.",
    { Unique: ["The Adorned", "Hateforge"], Lineage: ["Ixchel's Torment"], Key: ["The Trialmaster's Reliquary Key"] }),
  boss("simulacrum", "Apply a Simulacrum to a map with at least 100% Deliriousness. Survive all seven waves and collect the completion rewards.",
    { Unique: ["Voices", "Megalomaniac", "Melting Maelstrom"], Key: ["Tangmazu's Reliquary Key"] },
    { location: "100% Delirious map", condition: "Final wave" }),
  boss("raven-trickster", "Use Raven’s Reflection at the mirror in the Withered Willow. Defeat Tangmazu in the encounter.",
    { Augment: ["Raven-Touched Shard"], Unique: ["Split Personality"], Lineage: ["Trickster's Shard", "Tangmazu's Thurible"] }),
  {
    mechanic: "Corruption", target: "The Eater of Flesh", location: "Corrupted Nexus",
    how: "Run Corrupted Nexus maps. Look for the Eater of Flesh specifically. Other Nexus bosses have different rewards.",
    rewards: { Unique: ["The Gnashing Sash"] }, source: wiki("The Gnashing Sash"),
  },
  {
    mechanic: "Azmeri Spirits", target: "Possessed monsters", location: "Maps with Azmeri Spirits",
    how: "Follow a wisp until it possesses a monster. Kill the possessed monster for a chance at these rewards.",
    rewards: { Unique: ["Rite of Passage"], Key: ["Azmeri Reliquary Key"] },
  },
  boss("atziri", "Build a path to Atziri’s Chamber. Defeat the Red Queen, then take her medallion back to the entrance and open Atziri’s Vault.",
    { Lineage: ["Atziri's Communion", "Zerphi's Infamy", "Atziri's Impatience"] },
    { condition: "Atziri’s Vault" }),
  {
    mechanic: "Fate of the Vaal", target: "Hall of Reverence", location: "Atziri’s Temple",
    how: "Build and connect the Hall of Reverence in the temple. Open the Lineage Gems Vault in that room.",
    rewards: { Lineage: ["Guatelitzi's Ablation", "Hayoxi's Fulmination"] }, source: gemGuide,
  },
  {
    mechanic: "Conquerors of Wraeclast", challenge: true, target: "Sevira, Sovereign of Silas",
    location: "Bloodbound Guardians", condition: "Three Signets",
    requires: ["Sevira's First Signet", "Sevira's Second Signet", "Sevira's Third Signet"],
    how: "Collect the Signets at Rathmire, Lazarin and Morukoa castles. Give them to the Bloodbound Guardians, then follow Sevira from the rooftop and defeat her in the second arena.",
    rewards: { Lineage: ["Silas' Hunger", "Sevira's Devotion", "Sevira's Malice", "Greatwolf's Bane"], Unique: ["Pale Sovereign's Demand"] },
    source: "https://poe2db.tw/us/Sevira%2C_Sovereign_of_Silas",
  },
  boss("xesht", "Place a Breachlord Sac behind the Dreamer at the Monastery of the Keepers. Fight through the Twisted Domain and defeat Xesht.",
    { Lineage: ["Uul-Netol's Embrace", "Tul's Stillness", "Xoph's Pyre", "Esh's Radiance"], Key: ["Xesht's Reliquary Key"],
      Unique: ["Hand of Wisdom and Action", "Controlled Metamorphosis"] }),
  {
    mechanic: "Breach", target: "It That Was Tul & It That Was Esh", location: "Hive Colony",
    how: "Work through a Breach Stronghold to the central Hive Colony and defeat the pair. Save their Breachlord Sac to fight Xesht.",
    rewards: { Lineage: ["Breachlord's Rift", "Breachlord's Amalgam", "Esh's Prowess", "Tul's Avalanche"], Key: ["Breachlord Sac"] },
    source: "https://mobalytics.gg/poe-2/guides/breach",
  },
  boss("arbiter-of-divinity", "Bring an Origin Core to the Origin Tower and defeat the Arbiter of Divinity.",
    { Lineage: ["Her Declaration", "Seraph's Heart", "Prototype Seventeen", "Arbiter's Reach"] }),
  boss("arbiter-of-ash", "Collect the Ancient, Faded and Weathered Crisis Fragments. Use the set to challenge the Arbiter of Ash.",
    { Lineage: ["Arbiter's Ignition"], Unique: ["Prism of Belief", "Morior Invictus"], Key: ["The Arbiter's Reliquary Key"] }),
  {
    mechanic: "Expedition", target: "Verisium Remnants", location: "Expedition encounters",
    how: "Check the runeword rewards on each Verisium Remnant. Look for an offer of Aldur’s Legacy, inscribe the required runes and complete the encounter.",
    rewards: { Augment: ["Aldur's Legacy"] },
  },
  boss("olroth", "Explore Expedition Logbooks for Olroth. A Saga can help you target the encounter.",
    { Lineage: ["Uhtred's Exodus", "Uhtred's Omen", "Uhtred's Augury"], Key: ["Olroth's Reliquary Key"], Unique: ["Olroth's Resolve", "Heroic Tragedy"] }),
  boss("uhtred", "Hunt Uhtred for a Depleted Mana Rune. Use it with at least 10,000 current Mana and trade the Infused Mana Rune to Farrow for the wand.",
    { Unique: ["Runeseeker's Call"] }, { condition: "Quest reward · 10,000 Mana", source: wiki("Runeseeker's Call") }),
  boss("uhtred", "Find Uhtred in an Expedition Logbook and defeat him for a chance at his Lineage supports.",
    { Lineage: ["Uhtred's Rite", "Uhtred's Constellation"] }),
  boss("medved", "Look for the Sprawling Jungle in your Expedition Logbooks. Defeat Medved, the Fallen Seer.",
    { Lineage: ["Vorana's Siege"] }, { source: lineage }),
  {
    mechanic: "Expedition", target: "Vorana, Last to Fall", location: "Expedition Logbook",
    how: "Explore Expedition islands for Vorana. Medved’s Felling comes from Vorana, while Vorana’s Siege comes from Medved.",
    rewards: { Lineage: ["Medved's Felling"] }, source: gemGuide,
  },
  boss("styrn", "Find the Tomb of the Fallen Knight during an Expedition. Defeat Styrn inside the tomb.",
    { Lineage: ["Styrn's Mountain", "Styrn's Ferocity"] }),
  boss("aberration", "Defeat Olroth and use The Triskelion Reforged to reach the Aberration. Allow for the cost of reaching Olroth as well.",
    { Augment: ["Emergent Vigour", "Emergent Protection", "Emergent Possibility", "Emergent Instinct"], Lineage: ["Olroth's Conviction", "Olroth's Hubris"] }),
  boss("kulemak-full", "Enter with Kulemak’s Invitation. Let all the Liches empower the Vessel before defeating it to unlock the full reward pool.",
    { Unique: ["The Master's Reach", "Undying Hate"], Lineage: ["Tecrod's Revenge"] },
    { target: "Vessel of Kulemak", condition: "Fully empowered" }),
  {
    mechanic: "Abyss", target: "Large Abyssal Troves", location: "Abyssal Depths",
    how: "Follow Abysses into the Depths and open Large Abyssal Troves for their exclusive Lineage gems.",
    rewards: { Lineage: ["Amanamu's Tithe", "Kurgal's Leash", "Kulemak's Dominion"] }, source: lineage,
  },
  {
    mechanic: "Abyss", target: "Abyssal Depths", location: "Maps with Abysses",
    how: "Follow an Abyss into the Depths and collect the encounter rewards for a chance at an Abyssal Eye.",
    rewards: { Augment: ["Tecrod's Gaze", "Amanamu's Gaze", "Kurgal's Gaze", "Ulaman's Gaze"] },
  },
  {
    mechanic: "Abyss", target: "Lichborn rares", location: "Maps with Abysses",
    how: "Hunt rares with Amanamu’s Void, Ulaman’s Legion or Kurgal’s Final Gasp. Lure Amanamu’s rare outside its cloud before killing it.",
    rewards: { Omen: ["Omen of Light", "Omen of Abyssal Echoes", "Omen of Putrefaction"] },
  },
  {
    mechanic: "Ritual", target: "Ritual Favours", location: "Maps with Ritual Altars",
    how: "Complete the altars, then spend Tribute on the reward screen. Reroll for Omens and defer expensive offers for a later Ritual.",
    rewards: { Omen: ["Omen of the Hunt", "Omen of Chance", "Omen of Secret Compartments", "Omen of Whittling",
      "Omen of Sinistral Erasure", "Omen of Dextral Erasure", "Omen of Sinistral Annulment", "Omen of Dextral Annulment"] },
  },
  boss("the-bodach", "Attach five Calls of the Shadows to the effigy in Caer Tarth and complete the Rite of the Nameless.",
    { Augment: ["Carved Majesty", "Carved Mischief", "Carved Cunning", "Carved Tenacity"], Lineage: ["Mórrigan's Insight", "Catha's Brilliance"] }),
  boss("king-in-mists", "Use An Audience with the King to fight the King in the Mists in the Crux of Nothingness.",
    { Unique: ["Pragmatism", "Ingenuity", "From Nothing"], Key: ["Ritualistic Reliquary Key"] }),
];

const GENERAL = {
  general: true, target: "General drop pool", location: "Eligible areas",
  how: "This can drop during ordinary play in eligible areas. There is no dedicated boss to run for it. Treat it as a bonus while farming another target.",
  rewards: {
    Unique: ["Headhunter", "Mageblood", "Kalandra's Touch"],
    Currency: ["Mirror of Kalandra", "Hinekora's Lock"],
    Lineage: ["Dialla's Desire", "Doedre's Undoing", "Dominus' Grasp", "Kalisa's Crescendo", "Morgana's Tempest"],
  },
};

export function dropCatalogue(league) {
  return [...TARGETS, GENERAL]
    .filter(route => !route.challenge || league?.replace(/^HC /, "") === route.mechanic)
    .flatMap(route => Object.entries(route.rewards).flatMap(([kind, names]) => names.map(name => ({
      name, kind, route, source: route.source || (kind === "Lineage" ? lineage : wiki(name)),
    }))));
}
