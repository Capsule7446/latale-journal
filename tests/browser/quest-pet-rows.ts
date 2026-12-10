import type {
  ItemRef,
  RuleRows,
} from "../../contracts/reading-rules-v1/types.d.ts";
import { buildRulesPackage, slice } from "../fixtures/reading-rules-v1/package";

/**
 * STRUCTURAL rows for the browser tests of the quest and pet tabs. The producer package in this
 * repository has no rows for these collections (tests/fixtures/reading-rules-v1/rows.json only holds
 * forgeRecipes/consumableBuffSlots), and `itemQuestLinks` is not exported by any package yet
 * (wiki-data#9). Rows are contract-shaped (the loader validates every shard); numbers come from the
 * PANELS acceptance samples and the contract samples, every text field is null or a `<…>` placeholder.
 * They are not game data and never leave the test. Replace with real rows once exported.
 */
export const QUEST_ITEM = 1951325; // 指定的礼物名单 (4/1) in the items fixture
export const EVENT_ITEM = 1833011; // 神树试炼石 (4/0)
export const CARD_ITEM = 1986300; // 科隆图鉴 (4/4)
export const PET_ITEM = 10318202; // 10周年龙猫妹妹★ (5/1)
/** Items fixture entries the spec turns into a 兑换物 (4/6) and a 灵宠 (8/1) in a mutated copy. */
export const EXCHANGE_ITEM = 1951325;
export const SPIRIT_ITEM = 10318202;

const ref = (id: number): ItemRef => ({ id, state: "resolved" });
const hidden: ItemRef = { id: null, state: "excluded" };
const PLAIN = [8000003, 9020200, 9776001, 84905009, 751601];

type Rows = { [K in keyof RuleRows]?: RuleRows[K][] };

export const quest = (id: number, name: string | null): RuleRows["quests"] => ({
  id,
  name,
  completeNpcId: null,
  remote: 0,
  conditions: [],
  questChecks: [],
  prerequisiteIds: [],
  acquisition: [],
  acquisitionEffects: [],
  goals: [],
  consumption: [],
  rewardRanks: [],
});
const link = (
  slot: number,
  questId: number,
  role: RuleRows["itemQuestLinks"]["links"][number]["role"],
  count: number | null,
  rewardTierId: number | null = null,
  rank: number | null = rewardTierId === null ? null : 1,
) => ({ slot, questId, role, count, rewardTierId, rank });

const stat = (id: number, template: string): RuleRows["equipmentStatFormats"] => ({
  id,
  template,
  unit: "points",
});
const attribute = (slot: number, code: number, value: number) => ({
  slot,
  code,
  unit: "points" as const,
  value,
});
const effect = (id: number, name: string | null, description: string | null): RuleRows["growthEffects"] => ({
  id,
  name,
  description,
  buffName: null,
  buffDescription: null,
  descriptionSegments: null,
  buffDescriptionSegments: null,
  buffId: null,
  directAttribute: null,
  configuredProbabilityRaw: 10000,
  durationTenthsOfSecond: null,
  saveCheck: null,
  conditions: [],
  configuredAttack: null,
});
const monster = (id: number, name: string | null): RuleRows["monsters"] => ({
  id,
  name,
  level: 1,
  hp: "1",
  damageType: 0,
  attack: 0,
  element: 0,
  defense: 0,
  luck: 0,
  guard: 0,
  armor: 0,
  parry: 0,
  tenacity: 0,
  physicalMin: 0,
  physicalMax: 0,
  magicMin: 0,
  magicMax: 0,
  physicalDodge: 0,
  magicDodge: 0,
  freezeResistance: 0,
});

export const questPetRows: Rows = {
  publicItems: PLAIN.map((id) => ({ id, name: `<道具${id}>` })),
  equipmentStatFormats: [stat(1, "<属性甲> +%d"), stat(2, "<属性乙> +%d‰")],
  quests: [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114].map((id) =>
    quest(id, id === 105 ? null : `<任务${id}>`),
  ),
  // 4/1：四组各一行，奖励两档，一条持有要求，所属任务原值
  // 4/0：同一件被 12 个任务给奖励（超过 10 条要折叠）
  itemQuestLinks: [
    {
      id: QUEST_ITEM,
      ownerQuestRaw: 5,
      links: [
        link(1, 100, "acquireOnAccept", 1),
        link(2, 101, "goal", 3),
        link(3, 102, "consume", 3),
        link(4, 103, "reward", 1, 7),
        link(5, 104, "reward", null, 8),
        link(6, 105, "holdRequirement", 1),
      ],
    },
    {
      id: EVENT_ITEM,
      ownerQuestRaw: null,
      links: Array.from({ length: 12 }, (_, index) =>
        link(index + 1, 100 + (index % 15), "reward", index + 1, 7),
      ),
    },
  ],
  // 4/0 开包：另需钥匙；8 种结果（超过 6 种折叠），含一条只给 Ely 的
  openBoxContents: [
    {
      id: EVENT_ITEM,
      keys: [{ slot: 1, item: ref(PLAIN[0]), count: 1 }],
      boxCount: 1,
      results: [
        ...Array.from({ length: 7 }, (_, index) => ({
          slot: index + 1,
          group: index + 1,
          item: ref(PLAIN[index % PLAIN.length]) as ItemRef | null,
          count: index + 1,
          ely: null as number | null,
        })),
        { slot: 8, group: 8, item: null, count: 0, ely: 5000 },
      ],
    },
  ],
  // 4/6（改型副本）：一对一兑换
  // 数量没有来源：null＝未证，界面不能写成 × 1
  itemExchangeResults: [{ id: EXCHANGE_ITEM, result: ref(PLAIN[2]), count: null }],
  // 4/4 图鉴：两张卡，一张属于图鉴套装
  monsterCards: [
    {
      id: CARD_ITEM,
      effects: [
        { slot: 1, effectId: 11, memberId: 9001, monsterId: 5001, registrationPercent: 35 },
        { slot: 2, effectId: 12, memberId: 9002, monsterId: 5002, registrationPercent: 20 },
      ],
    },
  ],
  monsters: [monster(5001, "<怪物甲>"), monster(5002, null)],
  monsterCollectionMembers: [
    { id: 9001, monsterId: 5001, setId: 77, stats: [{ slot: 1, statId: 1, value: 30 }] },
    { id: 9002, monsterId: 5002, setId: null, stats: [] },
  ],
  monsterCollectionSets: [
    {
      id: 77,
      name: "<图鉴套装甲>",
      requiredCount: 5,
      visibleCount: 5,
      memberIds: [9001],
      bonuses: [{ slot: 1, type: 1, targetId: 2, value: 40 }],
    },
  ],
  // 5/1：潜力（一个材料数量为 0）、图鉴、阵容、技能、战宠段、成长形态
  petPotentials: [
    {
      id: PET_ITEM,
      activationMaterials: [
        { slot: 1, item: ref(PLAIN[0]), count: 3 },
        { slot: 2, item: ref(PLAIN[1]), count: 0 },
      ],
      tiers: [
        { slot: 3, mode: "aliceArrow", level: 3, attributes: [{ slot: 1, code: 1, unit: "points", min: 9, max: 12 }] },
        { slot: 2, mode: "normal", level: 2, attributes: [{ slot: 1, code: 2, unit: "percentagePoints", min: 5, max: 5 }] },
        {
          slot: 1,
          mode: "normal",
          level: 1,
          attributes: [
            { slot: 1, code: 1, unit: "points", min: 3, max: 6 },
            { slot: 2, code: 2, unit: "percentagePoints", min: 1, max: 2 },
          ],
        },
      ],
    },
  ],
  petCodexLinks: [{ id: PET_ITEM, codexIds: [301, 302] }],
  petCodexEntries: [
    {
      id: 301,
      name: "<图鉴甲>",
      attributes: [attribute(1, 1, 7)],
      effects: [{ slot: 1, id: 21 }],
      unlockItems: [{ slot: 1, item: ref(PLAIN[3]), count: 2 }],
    },
    { id: 302, name: null, attributes: [], effects: [], unlockItems: [] },
  ],
  // 方案 88 在两个槽位各出现一次（同一来源表、同一编号），只该列一次；共 6 个方案，每页 3 条要有第二页
  petFormationLinks: [
    {
      id: PET_ITEM,
      formations: [
        { slot: 1, source: "petFixedFormations", formationId: 88 },
        { slot: 2, source: "petFixedFormations", formationId: 88 },
        { slot: 3, source: "petFixedFormations", formationId: 89 },
        { slot: 4, source: "petFixedFormations", formationId: 90 },
        { slot: 5, source: "petCategoryFormations", formationId: 91 },
        { slot: 6, source: "petCategoryFormations", formationId: 92 },
        { slot: 7, source: "petCategoryFormations", formationId: 93 },
      ],
    },
  ],
  petFixedFormations: [88, 89, 90].map((id) => ({ id, bonusId: id + 500, required: [{ item: ref(PLAIN[0]), count: 1 }] })),
  petCategoryFormations: [91, 92, 93].map((id) => ({ id, bonusId: id + 500, required: [{ category: 1, count: 2 }] })),
  petFormationBonuses: [588, 589, 590, 591, 592, 593].map((id) => ({
    id,
    attributes: [attribute(1, 1, id - 500)],
    effects: id === 588 ? [{ slot: 1, id: 21 }] : [],
  })),
  growthEffects: [effect(11, "<效果十一>", null), effect(12, null, null), effect(21, "<特效甲>", "<特效甲原文>")],
  petSkillItems: [{ id: PET_ITEM, skills: [{ slot: 1, id: 4001 }, { slot: 2, id: 4002 }] }],
  skills: [
    { id: 4001, name: "<宠物技能甲>", description: "<宠物技能甲原文>", baseRank: 1, maxRank: 1, attributes: [], useStageIds: [] },
  ],
  battlePetProfiles: [
    { id: PET_ITEM, quality: 3, levelCap: 60, statedLevelCap: 50, growthType: 2, growthTypeLabel: null, statedGrowthType: null, statedGrowthTypeLabel: null },
  ],
  superPetForms: [
    { id: PET_ITEM, forms: [{ slot: 1, level: 1, formClassId: 11 }, { slot: 2, level: 50, formClassId: 12 }] },
  ],
  // 8/1（改型副本）：成长形态、初始灵力、期限、口粮、转生来源
  spiritGrowthForms: [
    { id: SPIRIT_ITEM, forms: [{ slot: 1, level: 1, formClassId: 31 }, { slot: 2, level: 50, formClassId: 32 }, { slot: 3, level: 100, formClassId: 33 }] },
  ],
  spiritPetForms: [{ id: SPIRIT_ITEM, initialSpirit: 1500 }],
  itemUseEffects: [
    { id: SPIRIT_ITEM, cooldownTenthsOfSecond: null, cooldownGroupId: null, cooldownApplyGroupId: null, validityHours: 720, grantedSkills: [], effects: [], statedDurations: [] },
  ],
  spiritFood: [
    { id: PLAIN[0], spiritPerEffectiveFeeding: 1 },
    { id: PLAIN[1], spiritPerEffectiveFeeding: 3 },
  ],
  spiritRebirthSources: [{ id: SPIRIT_ITEM, sources: [{ slot: 1, configurationId: 700 }] }],
  spiritRebirthConfigurations: [
    {
      id: 700,
      form: ref(PLAIN[4]),
      level: 50,
      material: ref(PLAIN[0]),
      tiers: [
        { slot: 1, modelScoreExclusiveLowerBound: 0, result: ref(PLAIN[2]) },
        { slot: 2, modelScoreExclusiveLowerBound: 500, result: ref(SPIRIT_ITEM) },
        { slot: 3, modelScoreExclusiveLowerBound: 900, result: hidden },
      ],
    },
  ],
};

const sorted = (rows: { id: number }[]) => [...rows].sort((a, b) => a.id - b.id);

/**
 * A rules package of the real producer subset plus these structural rows (the slice is restored).
 * `omit` removes whole collections (declared empty, as a producer that has not exported them yet).
 */
export function buildQuestPetPackage(
  databaseSha256: string,
  extra: Rows = {},
  omit: (keyof RuleRows)[] = [],
) {
  const collections = slice.collections as Record<string, { id: number }[] | undefined>;
  const before = { ...collections };
  try {
    for (const [name, rows] of Object.entries({ ...questPetRows, ...extra }) as [
      string,
      { id: number }[],
    ][]) {
      const real = before[name] ?? [];
      collections[name] = sorted([
        ...real,
        ...rows.filter((row) => !real.some((existing) => existing.id === row.id)),
      ]);
    }
    for (const name of omit) delete collections[name];
    return buildRulesPackage({ databaseSha256 });
  } finally {
    for (const name of Object.keys(collections)) delete collections[name];
    Object.assign(collections, before);
  }
}
