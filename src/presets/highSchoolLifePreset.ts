import type {
  SourceColumnRule,
  SpinProject,
  WheelItem,
} from '../core/types';

const PROVINCES = [
  '澳门', '台湾', '北京', '天津', '上海', '重庆', '河北', '山西',
  '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽', '福建', '江西',
  '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '四川',
  '贵州', '云南', '陕西', '甘肃', '青海', '内蒙古', '宁夏', '新疆',
  '西藏', '香港',
];

const GRADE7_DEFAULTS = [
  { key: 'sss', label: 'SSS', value: 7, weight: 1, color: '#FF4D4F' },
  { key: 's', label: 'S', value: 6, weight: 3, color: '#FF9F1C' },
  { key: 'a', label: 'A', value: 5, weight: 3, color: '#8CD741' },
  { key: 'b', label: 'B', value: 4, weight: 3, color: '#10C469' },
  { key: 'c', label: 'C', value: 3, weight: 3, color: '#18C4D8' },
  { key: 'd', label: 'D', value: 2, weight: 3, color: '#3B82F6' },
  { key: 'e', label: 'E', value: 1, weight: 3, color: '#8B5CF6' },
] as const;

/** 生成 7 档（SSS~E，背后数值 7..1，基础比例 1:3:3:3:3:3:3）文本选项 */
function makeGrade7Items(
  prefix: string,
  labels?: readonly [string, string, string, string, string, string, string]
): WheelItem[] {
  return GRADE7_DEFAULTS.map((g, idx) => ({
    id: `${prefix}_${g.key}`,
    label: labels ? labels[idx] : g.label,
    value: g.value,
    weight: g.weight,
    color: g.color,
  }));
}

const SCORE_150_TIERS = [
  { key: 'lt30', label: '30以下', value: 20, baseWeight: 0.6 },
  { key: '30_50', label: '30-50', value: 40, baseWeight: 1.5 },
  { key: '50_70', label: '50-70', value: 60, baseWeight: 2.5 },
  { key: '70_90', label: '70-90', value: 80, baseWeight: 4.0 },
  { key: '90_100', label: '90-100', value: 95, baseWeight: 4.5 },
  { key: '100_110', label: '100-110', value: 105, baseWeight: 4.5 },
  { key: '110_120', label: '110-120', value: 115, baseWeight: 4.0 },
  { key: '120_130', label: '120-130', value: 125, baseWeight: 3.0 },
  { key: '130_140', label: '130-140', value: 135, baseWeight: 2.0 },
  { key: '140_150', label: '140-150', value: 145, baseWeight: 1.0 },
] as const;

/** 生成 150 分制 10 档分段选项（可选动态钟形 weightExpr） */
function make150ScoreItems(
  prefix: string,
  centerExpr?: string,
  spread = 24
): WheelItem[] {
  const weightExpr = centerExpr
    ? `exp(-0.5 * ((x - (${centerExpr})) / ${spread}) ^ 2)`
    : undefined;
  return SCORE_150_TIERS.map((tier) => ({
    id: `${prefix}_${tier.key}`,
    label: tier.label,
    value: tier.value,
    ...(weightExpr ? { weightExpr } : { weight: tier.baseWeight }),
  }));
}

const SCORE_100_TIERS = [
  { key: 'lt20', label: '20以下', value: 15, baseWeight: 0.6 },
  { key: '20_40', label: '20-40', value: 30, baseWeight: 2.0 },
  { key: '40_60', label: '40-60', value: 50, baseWeight: 3.5 },
  { key: '60_70', label: '60-70', value: 65, baseWeight: 4.0 },
  { key: '70_80', label: '70-80', value: 75, baseWeight: 4.0 },
  { key: '80_90', label: '80-90', value: 85, baseWeight: 3.5 },
  { key: '90_100', label: '90-100', value: 95, baseWeight: 2.2 },
] as const;

/** 生成 100 分制 7 档分段选项（可选动态钟形 weightExpr） */
function make100ScoreItems(
  prefix: string,
  centerExpr?: string,
  spread = 20
): WheelItem[] {
  const weightExpr = centerExpr
    ? `exp(-0.5 * ((x - (${centerExpr})) / ${spread}) ^ 2)`
    : undefined;
  return SCORE_100_TIERS.map((tier) => ({
    id: `${prefix}_${tier.key}`,
    label: tier.label,
    value: tier.value,
    ...(weightExpr ? { weightExpr } : { weight: tier.baseWeight }),
  }));
}

/** 为选科前各科成绩生成「初中成绩水平 + 对应天赋属性」分列乘数规则 */
function makePreSubjectRules(
  prefix: string,
  maxScore: 150 | 100,
  secondaryWheelId: string,
  secondaryName: string
): SourceColumnRule[] {
  const hiMin = maxScore === 150 ? 110 : 75;
  const hiMax = maxScore === 150 ? 150 : 100;
  const loMin = 0;
  const loMax = maxScore === 150 ? 70 : 45;

  const makeRule = (
    ruleId: string,
    sourceWheelId: string,
    sourceLabel: string,
    hiBoost: number,
    loBoost: number
  ): SourceColumnRule => ({
    id: ruleId,
    sourceWheelId,
    scope: 'wheel',
    columns: [
      {
        id: `${ruleId}_high`,
        name: `${sourceLabel}顶尖(SSS/S)`,
        values: [7, 6],
        defaultMultiplier: 1,
        numericRanges: [
          { id: `${ruleId}_hr1`, min: hiMin, max: hiMax, multiplier: hiBoost },
          { id: `${ruleId}_hr2`, min: loMin, max: loMax, multiplier: 0.35 },
        ],
      },
      {
        id: `${ruleId}_mid`,
        name: `${sourceLabel}中等(A/B/C)`,
        values: [5, 4, 3],
        defaultMultiplier: 1,
      },
      {
        id: `${ruleId}_low`,
        name: `${sourceLabel}薄弱(D/E)`,
        values: [2, 1],
        defaultMultiplier: 1,
        numericRanges: [
          { id: `${ruleId}_lr1`, min: hiMin, max: hiMax, multiplier: 0.35 },
          { id: `${ruleId}_lr2`, min: loMin, max: loMax, multiplier: loBoost },
        ],
      },
    ],
  });

  return [
    makeRule(`${prefix}_r_mid`, 'hs_middle_grade', '初中成绩', 2.4, 2.2),
    makeRule(`${prefix}_r_sec`, secondaryWheelId, secondaryName, 1.8, 1.7),
  ];
}

const EDU_ITEMS_BASE = [
  { key: 'illiterate', label: '文盲', value: 1, weight: 0.6 },
  { key: 'primary', label: '小学', value: 2, weight: 1.5 },
  { key: 'middle', label: '初中', value: 3, weight: 2.8 },
  { key: 'high', label: '高中或中专', value: 4, weight: 3.0 },
  { key: 'college', label: '大学专科', value: 5, weight: 2.5 },
  { key: 'bachelor', label: '大学本科', value: 6, weight: 2.5 },
  { key: 'master', label: '研究生', value: 7, weight: 1.1 },
] as const;

function makeEduItems(prefix: string): WheelItem[] {
  return EDU_ITEMS_BASE.map((e) => ({
    id: `${prefix}_${e.key}`,
    label: e.label,
    value: e.value,
    weight: e.weight,
  }));
}

function makeEduCityRule(prefix: string): SourceColumnRule {
  return {
    id: `${prefix}_city_rule`,
    sourceWheelId: 'hs_city_tier',
    scope: 'wheel',
    columns: [
      {
        id: `${prefix}_city_core`,
        name: '核心城市/省会/特区',
        values: ['直辖市核心区', '特区繁华都会区', '省会城市'],
        defaultMultiplier: 1,
        itemMultipliers: {
          [`${prefix}_illiterate`]: 0.3,
          [`${prefix}_primary`]: 0.5,
          [`${prefix}_bachelor`]: 1.8,
          [`${prefix}_master`]: 2.2,
        },
      },
      {
        id: `${prefix}_city_rural`,
        name: '县城与乡镇',
        values: ['县城城区', '乡镇农村'],
        defaultMultiplier: 1,
        itemMultipliers: {
          [`${prefix}_illiterate`]: 1.6,
          [`${prefix}_primary`]: 1.5,
          [`${prefix}_middle`]: 1.3,
          [`${prefix}_bachelor`]: 0.65,
          [`${prefix}_master`]: 0.45,
        },
      },
    ],
  };
}

const SUBJECT_9 = [
  { key: 'chinese', label: '语文', baseWeight: 1.4 },
  { key: 'math', label: '数学', baseWeight: 1.4 },
  { key: 'english', label: '英语', baseWeight: 1.4 },
  { key: 'physics', label: '物理', baseWeight: 1.0 },
  { key: 'chem', label: '化学', baseWeight: 1.0 },
  { key: 'bio', label: '生物', baseWeight: 1.0 },
  { key: 'history', label: '历史', baseWeight: 1.0 },
  { key: 'geo', label: '地理', baseWeight: 1.0 },
  { key: 'politics', label: '政治', baseWeight: 1.0 },
] as const;

const CADRE_ROLES = [
  '班长',
  '副班长',
  '学习委员',
  '纪律委员',
  '体育委员',
  '文艺委员',
  '生活委员',
  '团支书',
];

const MOOD_LIST = [
  '紧绷',
  '多愁善感',
  '面无表情',
  '乐观',
  '悲观',
  '易怒',
  '敏感',
  '麻木',
  '元气',
  '抑郁',
  '松弛',
];

const HABIT_LIST = [
  '拖延症',
  '强迫症',
  '完美主义',
  '空想派',
  '天然呆',
  '嘴硬',
  '老好人',
  '讨好型',
  '记仇',
  '杠精',
  '爱摆烂',
  '卷王',
  '怕麻烦',
  '爱操心',
  '摸鱼',
  '劳模',
  '急性子',
  '慢半拍',
];

const EXAM_VALUE_LABELS: Record<string, string> = {
  '300': '300以下',
  '700': '700以上',
};

/** 生成 3+1+2 选科组合动态权重公式：按方向隐藏另一半，并根据两门再选科选科前成绩指数加权 */
function makeComboExpr(
  direction: '物理方向' | '历史方向',
  subj1: string,
  subj2: string,
  baseWeight: number
): string {
  const hiddenDir = direction === '物理方向' ? '历史方向' : '物理方向';
  return `@选科方向 == "${hiddenDir}" ? 0 : (@${subj1} > 0 && @${subj2} > 0 ? max(0.3, ${baseWeight} * exp(((@${subj1} + @${subj2}) / 2 - 60) * 0.032)) : ${baseWeight})`;
}

const HIGHER_ED_HUBS = new Set([
  '北京',
  '上海',
  '江苏',
  '广东',
  '湖北',
  '陕西',
  '浙江',
  '四川',
]);

const ART_MAJORS = [
  '哲学',
  '法学',
  '经济学',
  '政治学',
  '金融学',
  '公安学',
  '师范类',
  '汉语言文学',
  '外语类',
  '新闻学',
  '历史学',
  '心理学',
  '工商管理',
  '公共管理',
  '图书情报学',
  '电子商务',
  '旅游管理',
];

const SCIENCE_MAJORS = [
  { name: '计算机类', chemBoost: false },
  { name: '软件工程', chemBoost: false },
  { name: '人工智能', chemBoost: false },
  { name: '电子信息类', chemBoost: false },
  { name: '自动化类', chemBoost: false },
  { name: '电气工程', chemBoost: false },
  { name: '机械类', chemBoost: false },
  { name: '航空航天类', chemBoost: false },
  { name: '兵器类', chemBoost: false },
  { name: '核工程类', chemBoost: false },
  { name: '土木类', chemBoost: false },
  { name: '建筑类', chemBoost: false },
  { name: '交通运输类', chemBoost: false },
  { name: '水利类', chemBoost: false },
  { name: '测绘类', chemBoost: false },
  { name: '能源动力类', chemBoost: false },
  { name: '材料类', chemBoost: true },
  { name: '化工与制药类', chemBoost: true },
  { name: '环境科学与工程', chemBoost: true },
  { name: '生物医学工程', chemBoost: true },
  { name: '数学类', chemBoost: false },
  { name: '物理学类', chemBoost: false },
  { name: '化学类', chemBoost: true },
  { name: '天文学类', chemBoost: false },
  { name: '地理科学类', chemBoost: false },
  { name: '大气科学类', chemBoost: false },
  { name: '海洋科学类', chemBoost: false },
  { name: '地球物理学类', chemBoost: false },
  { name: '地质学类', chemBoost: false },
  { name: '生物科学类', chemBoost: true },
  { name: '统计学类', chemBoost: false },
  { name: '力学类', chemBoost: false },
  { name: '临床医学', chemBoost: true },
  { name: '口腔医学', chemBoost: true },
  { name: '基础医学', chemBoost: true },
  { name: '预防医学', chemBoost: true },
  { name: '中医学类', chemBoost: true },
  { name: '药学类', chemBoost: true },
  { name: '护理学类', chemBoost: true },
  { name: '农学类', chemBoost: true },
  { name: '金融工程', chemBoost: false },
  { name: '管理科学与工程', chemBoost: false },
];

type UniversityTier =
  | 'T1'
  | 'T2A'
  | 'T2B'
  | 'T3'
  | 'T4'
  | 'T5_985'
  | 'T5_211'
  | 'SUB600';

interface UniversityCatalogEntry {
  id: string;
  label: string;
  province: string | null;
  tier: UniversityTier;
  stemBias?: 'stem' | 'arts';
}

/** 39 所 985 + 国科大 + 港三 + 顶尖/知名 211 + 600 分以下层次目录（供录取院校与省份锁盘共用） */
const UNIVERSITY_CATALOG: readonly UniversityCatalogEntry[] = [
  // T1: 清北（700以上主导，680强竞争，660保留约1%捡漏）
  { id: 'hs_au_thu', label: '清华大学', province: '北京', tier: 'T1', stemBias: 'stem' },
  { id: 'hs_au_pku', label: '北京大学', province: '北京', tier: 'T1', stemBias: 'arts' },
  // T2A: 复交（660-680主力，700急剧压缩，640保留捡漏）
  { id: 'hs_au_fdu', label: '复旦大学', province: '上海', tier: 'T2A', stemBias: 'arts' },
  { id: 'hs_au_sjtu', label: '上海交通大学', province: '上海', tier: 'T2A' },
  // T2B: 华五其余 / 人大 / 国科大 / 港三
  { id: 'hs_au_zju', label: '浙江大学', province: '浙江', tier: 'T2B' },
  { id: 'hs_au_nju', label: '南京大学', province: '江苏', tier: 'T2B', stemBias: 'arts' },
  { id: 'hs_au_ustc', label: '中国科学技术大学', province: '安徽', tier: 'T2B', stemBias: 'stem' },
  { id: 'hs_au_ruc', label: '中国人民大学', province: '北京', tier: 'T2B', stemBias: 'arts' },
  { id: 'hs_au_ucas', label: '中国科学院大学', province: '北京', tier: 'T2B', stemBias: 'stem' },
  { id: 'hs_au_hk3', label: '香港顶尖名校(港大/港中文等)', province: '香港', tier: 'T2B' },
  // T3: 上位 985 / 航开济 / 强势名校（640-660主力，620保留捡漏）
  { id: 'hs_au_buaa', label: '北京航空航天大学', province: '北京', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_tongji', label: '同济大学', province: '上海', tier: 'T3' },
  { id: 'hs_au_bit', label: '北京理工大学', province: '北京', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_nku', label: '南开大学', province: '天津', tier: 'T3', stemBias: 'arts' },
  { id: 'hs_au_tju', label: '天津大学', province: '天津', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_whu', label: '武汉大学', province: '湖北', tier: 'T3', stemBias: 'arts' },
  { id: 'hs_au_hust', label: '华中科技大学', province: '湖北', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_xjtu', label: '西安交通大学', province: '陕西', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_hit', label: '哈尔滨工业大学', province: '黑龙江', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_seu', label: '东南大学', province: '江苏', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_sysu', label: '中山大学', province: '广东', tier: 'T3', stemBias: 'arts' },
  { id: 'hs_au_bnu', label: '北京师范大学', province: '北京', tier: 'T3', stemBias: 'arts' },
  { id: 'hs_au_uestc', label: '电子科技大学', province: '四川', tier: 'T3', stemBias: 'stem' },
  { id: 'hs_au_xmu', label: '厦门大学', province: '福建', tier: 'T3', stemBias: 'arts' },
  // T4: 中坚 985（620-640主力，600保留捡漏）
  { id: 'hs_au_scut', label: '华南理工大学', province: '广东', tier: 'T4', stemBias: 'stem' },
  { id: 'hs_au_nwpu', label: '西北工业大学', province: '陕西', tier: 'T4', stemBias: 'stem' },
  { id: 'hs_au_scu', label: '四川大学', province: '四川', tier: 'T4' },
  { id: 'hs_au_sdu', label: '山东大学', province: '山东', tier: 'T4' },
  { id: 'hs_au_csu', label: '中南大学', province: '湖南', tier: 'T4' },
  { id: 'hs_au_hnu', label: '湖南大学', province: '湖南', tier: 'T4' },
  { id: 'hs_au_ecnu', label: '华东师范大学', province: '上海', tier: 'T4', stemBias: 'arts' },
  { id: 'hs_au_dlut', label: '大连理工大学', province: '辽宁', tier: 'T4', stemBias: 'stem' },
  { id: 'hs_au_cau', label: '中国农业大学', province: '北京', tier: 'T4' },
  { id: 'hs_au_cqu', label: '重庆大学', province: '重庆', tier: 'T4' },
  { id: 'hs_au_nudt', label: '国防科技大学', province: '湖南', tier: 'T4', stemBias: 'stem' },
  { id: 'hs_au_jlu', label: '吉林大学', province: '吉林', tier: 'T4' },
  // T5_985: 性价比/末流 985（600-620主力，580保留捡漏）
  { id: 'hs_au_neu', label: '东北大学', province: '辽宁', tier: 'T5_985', stemBias: 'stem' },
  { id: 'hs_au_lzu', label: '兰州大学', province: '甘肃', tier: 'T5_985' },
  { id: 'hs_au_ouc', label: '中国海洋大学', province: '山东', tier: 'T5_985' },
  { id: 'hs_au_muc', label: '中央民族大学', province: '北京', tier: 'T5_985', stemBias: 'arts' },
  { id: 'hs_au_nwafu', label: '西北农林科技大学', province: '陕西', tier: 'T5_985' },
  // T5_211: 顶尖与知名 211 / 双一流
  { id: 'hs_au_top211', label: '顶尖行业211(两财一贸/两电一邮/法大等)', province: null, tier: 'T5_211' },
  { id: 'hs_au_good211', label: '知名211 / 双一流高校', province: null, tier: 'T5_211' },
  // SUB600: 600分以下常规高校层次
  { id: 'hs_au_tier1', label: '省属重点一本 / 双一流', province: null, tier: 'SUB600' },
  { id: 'hs_au_pub', label: '普通公办本科', province: null, tier: 'SUB600' },
  { id: 'hs_au_priv', label: '民办本科 / 独立学院', province: null, tier: 'SUB600' },
  { id: 'hs_au_voc', label: '高职专科院校', province: null, tier: 'SUB600' },
];

function provItemId(province: string): string {
  const idx = PROVINCES.indexOf(province);
  if (idx < 0) throw new Error(`Unknown province in university catalog: ${province}`);
  return `hs_ap_${idx}`;
}

function buildUniversityOriginColumns() {
  const byProv = new Map<string, string[]>();
  for (const entry of UNIVERSITY_CATALOG) {
    if (!entry.province) continue;
    const list = byProv.get(entry.province) ?? [];
    list.push(entry.id);
    byProv.set(entry.province, list);
  }
  const boostByProv: Record<string, number> = {
    香港: 2.2,
    浙江: 1.7,
    上海: 1.6,
    广东: 1.6,
    天津: 1.6,
  };
  return Array.from(byProv.entries()).map(([prov, itemIds]) => {
    const boost = boostByProv[prov] ?? 1.5;
    const itemMultipliers: Record<string, number> = {};
    for (const id of itemIds) itemMultipliers[id] = boost;
    return {
      id: `hs_au_orig_${PROVINCES.indexOf(prov)}`,
      name: `${prov}生源倾斜`,
      values: [prov],
      defaultMultiplier: 1,
      itemMultipliers,
    };
  });
}

function buildProvLockColumnsFromCatalog() {
  const byProv = new Map<string, string[]>();
  for (const entry of UNIVERSITY_CATALOG) {
    if (!entry.province) continue;
    const list = byProv.get(entry.province) ?? [];
    list.push(entry.label);
    byProv.set(entry.province, list);
  }
  return Array.from(byProv.entries()).map(([prov, labels]) => ({
    id: `hs_ap_u_${PROVINCES.indexOf(prov)}`,
    name: `锁定${prov}高校`,
    values: labels,
    defaultMultiplier: 0,
    itemMultipliers: { [provItemId(prov)]: 1 },
  }));
}

const CONCRETE_UNIV_PROVINCES = Array.from(
  new Set(
    UNIVERSITY_CATALOG.map((u) => u.province).filter((p): p is string => Boolean(p))
  )
);

/** 为有 985 / 港三的 19 个省区设置分档保底与权重，防止与锁定高校规则相乘时归零 */
function makeScoreProvMultipliers(
  overrides: Record<string, number>,
  other985Floor: number
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const prov of CONCRETE_UNIV_PROVINCES) {
    result[provItemId(prov)] = overrides[prov] ?? other985Floor;
  }
  return result;
}

/**
 * 内置预设：「随机高中人生（深度联动版）」
 * 基于「随机高中人生」完整流程升级：涵盖 8 大阶段共 94 个转盘，
 * 通过自动隐藏不合理选项、跨阶段分支跳转、数值动态偏移与多盘分列乘数实现全程真实联动。
 */
export const HIGH_SCHOOL_LIFE_PRESET: SpinProject = {
  id: 'preset_high_school_life_v1',
  name: '随机高中人生（深度联动版）',
  description:
    '覆盖学籍地域、体质性格、选科分班、校园作息（含晚自习）到一二三模与高考精准分档录取的 94 盘深度联动高中模拟器',
  schemaVersion: 1,
  presetRevision: 3,
  wheels: [
    // =========================================================================
    // 一、出身与基础档案（5 盘）
    // =========================================================================
    {
      id: 'hs_origin',
      name: '学籍',
      zone: '一、出身与基础档案',
      description:
        '34 个省级行政区：贯穿身高、家庭经济、性格社交、教育模式、作息时差、文体、高考与复读的全链路地域因子',
      mode: 'text',
      items: PROVINCES.map((name, idx) => ({
        id: `hs_prov_${idx}`,
        label: name,
        value: name,
        weight: 1,
      })),
    },
    {
      id: 'hs_city_tier',
      name: '成长所在地',
      zone: '一、出身与基础档案',
      description: '随 @学籍 自动变身：自动隐藏不适用的直辖市、普通省或特区选项',
      mode: 'text',
      items: [
        {
          id: 'hs_city_capital',
          label: '省会城市',
          weightExpr:
            'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
        },
        {
          id: 'hs_city_pref',
          label: '普通地级市',
          weightExpr:
            'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
        },
        {
          id: 'hs_city_county',
          label: '县城城区',
          weightExpr:
            'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
        },
        {
          id: 'hs_city_rural',
          label: '乡镇农村',
          weightExpr:
            'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
        },
        {
          id: 'hs_city_m_core',
          label: '直辖市核心区',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆") ? 1.2 : 0',
        },
        {
          id: 'hs_city_m_sub',
          label: '直辖市近郊',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆") ? 1 : 0',
        },
        {
          id: 'hs_city_m_out',
          label: '直辖市远郊',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆") ? 0.8 : 0',
        },
        {
          id: 'hs_city_sar_core',
          label: '特区繁华都会区',
          weightExpr: 'in(@学籍, "香港", "澳门") ? 1.4 : 0',
        },
        {
          id: 'hs_city_sar_quiet',
          label: '特区静谧社区',
          weightExpr: 'in(@学籍, "香港", "澳门") ? 0.8 : 0',
        },
      ],
    },
    {
      id: 'hs_gender',
      name: '性别',
      zone: '一、出身与基础档案',
      description: '决定后续身高与体重的正态分布峰值中心',
      mode: 'text',
      items: [
        { id: 'hs_g_male', label: '男', value: '男', weight: 1, color: '#2F80ED' },
        { id: 'hs_g_female', label: '女', value: '女', weight: 1, color: '#F44BA8' },
      ],
    },
    {
      id: 'hs_height',
      name: '身高',
      zone: '一、出身与基础档案',
      description: '数字正态盘：随 @性别（男175/女162）与 @学籍 南北平均身高动态偏移',
      mode: 'numeric',
      numeric: {
        start: 145,
        end: 195,
        step: 5,
        unit: 'cm',
        valueLabels: {
          '145': '145cm以下',
          '195': '195cm以上',
        },
      },
      distribution: {
        type: 'normal',
        centerExpr: '@性别 == "女" ? 162 : 175',
        spread: 8,
      },
      sourceColumnRules: [
        {
          id: 'hs_ht_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ht_north',
              name: '北方高挑区(+4cm)',
              values: ['山东', '黑龙江', '吉林', '辽宁', '北京', '天津', '河北', '内蒙古'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 4 },
            },
            {
              id: 'hs_ht_mid',
              name: '中原西北偏高区(+2cm)',
              values: ['河南', '山西', '陕西', '新疆', '宁夏', '江苏'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 2 },
            },
            {
              id: 'hs_ht_south',
              name: '西南华南偏秀气区(-4cm)',
              values: ['广西', '贵州', '云南', '海南', '广东', '四川', '重庆', '江西', '湖南', '福建'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -4 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_weight',
      name: '体重',
      zone: '一、出身与基础档案',
      description: '数字正态盘：随 @性别 与 @身高 自动计算理想体态中心',
      mode: 'numeric',
      numeric: {
        start: 40,
        end: 95,
        step: 5,
        unit: 'kg',
        valueLabels: {
          '40': '40kg以下',
          '95': '95kg以上',
        },
      },
      distribution: {
        type: 'normal',
        centerExpr:
          '@身高 > 0 ? (@身高 - (@性别 == "女" ? 109 : 104)) : (@性别 == "女" ? 53 : 68)',
        spread: 10,
      },
    },

    // =========================================================================
    // 二、家庭与天赋属性（11 盘）
    // =========================================================================
    {
      id: 'hs_appearance',
      name: '外貌',
      zone: '二、家庭与天赋属性',
      description: '7 档颜值评分（SSS 极稀有 1:3 比例），影响后续校园恋爱概率',
      mode: 'text',
      items: makeGrade7Items('hs_app'),
    },
    {
      id: 'hs_family_bg',
      name: '家庭背景',
      zone: '二、家庭与天赋属性',
      description:
        '受 @学籍 地域人口结构影响；抽中「单亲家庭」自动跳过父亲学历；「孤儿」直入经济水平',
      mode: 'text',
      items: [
        { id: 'hs_fbg_normal', label: '正常家庭', weight: 48 },
        { id: 'hs_fbg_many', label: '弟弟妹妹众多', weight: 15 },
        {
          id: 'hs_fbg_single',
          label: '单亲家庭',
          weight: 15,
          jumpToWheelId: 'hs_mother_edu',
        },
        { id: 'hs_fbg_reorg', label: '重组家庭', weight: 10 },
        { id: 'hs_fbg_left', label: '留守家庭', weight: 10 },
        {
          id: 'hs_fbg_orphan',
          label: '孤儿',
          weight: 2,
          jumpToWheelId: 'hs_economy',
        },
      ],
      sourceColumnRules: [
        {
          id: 'hs_fbg_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_fbg_onechild',
              name: '高独生率地区',
              values: ['上海', '北京', '天津', '辽宁', '吉林', '黑龙江', '江苏'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_fbg_normal: 1.25,
                hs_fbg_many: 0.25,
                hs_fbg_left: 0.3,
              },
            },
            {
              id: 'hs_fbg_multi',
              name: '多子女传统区',
              values: ['广东', '广西', '福建', '江西', '海南', '宁夏', '新疆', '西藏', '青海'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_fbg_many: 2.2,
              },
            },
            {
              id: 'hs_fbg_migrant',
              name: '中西部外出务工大省',
              values: ['河南', '安徽', '四川', '贵州', '湖南', '湖北', '重庆', '甘肃'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_fbg_left: 1.9,
                hs_fbg_many: 1.35,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_father_edu',
      name: '父亲学历',
      zone: '二、家庭与天赋属性',
      description: '随成长所在地影响高学历权重；单亲家庭与孤儿由上盘自动跳过',
      mode: 'text',
      items: makeEduItems('hs_fedu'),
      sourceColumnRules: [makeEduCityRule('hs_fedu')],
    },
    {
      id: 'hs_mother_edu',
      name: '母亲学历',
      zone: '二、家庭与天赋属性',
      description: '随 @父亲学历 与 @成长所在地 协同变化',
      mode: 'text',
      items: makeEduItems('hs_medu'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        makeEduCityRule('hs_medu'),
        {
          id: 'hs_medu_fedu_rule',
          sourceWheelId: 'hs_father_edu',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_medu_f_hi',
              name: '父高学历(专/本/研)',
              values: [5, 6, 7],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_medu_illiterate: 0.35,
                hs_medu_primary: 0.5,
                hs_medu_college: 1.5,
                hs_medu_bachelor: 1.8,
                hs_medu_master: 2.0,
              },
            },
            {
              id: 'hs_medu_f_lo',
              name: '父初小学历',
              values: [1, 2, 3],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_medu_illiterate: 1.5,
                hs_medu_primary: 1.6,
                hs_medu_middle: 1.4,
                hs_medu_bachelor: 0.6,
                hs_medu_master: 0.4,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_economy',
      name: '经济水平',
      zone: '二、家庭与天赋属性',
      description: '受 @学籍 区域发展、成长所在地、父母学历与家庭背景共同加权；影响择校资源',
      mode: 'text',
      items: makeGrade7Items('hs_eco', [
        'SSS（富可敌国）',
        'S（富甲一方）',
        'A（小有资产）',
        'B（平凡小康）',
        'C（生活拮据）',
        'D（家徒四壁）',
        'E（负债累累）',
      ]),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_eco_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_eco_o_tier1',
              name: '一线及港澳台',
              values: ['北京', '上海', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 2.0,
                hs_eco_s: 1.7,
                hs_eco_a: 1.4,
                hs_eco_d: 0.45,
                hs_eco_e: 0.5,
              },
            },
            {
              id: 'hs_eco_o_coast',
              name: '沿海经济强省',
              values: ['江苏', '浙江', '广东', '福建', '天津', '山东'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 1.4,
                hs_eco_s: 1.4,
                hs_eco_a: 1.3,
                hs_eco_d: 0.7,
              },
            },
            {
              id: 'hs_eco_o_west',
              name: '西部欠发达省区',
              values: ['甘肃', '青海', '贵州', '云南', '宁夏', '西藏', '广西'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 0.4,
                hs_eco_s: 0.6,
                hs_eco_c: 1.35,
                hs_eco_d: 1.5,
              },
            },
          ],
        },
        {
          id: 'hs_eco_city',
          sourceWheelId: 'hs_city_tier',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_eco_c_core',
              name: '一线/省会/特区',
              values: ['直辖市核心区', '特区繁华都会区', '省会城市'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 2.0,
                hs_eco_s: 1.8,
                hs_eco_a: 1.4,
                hs_eco_d: 0.55,
              },
            },
            {
              id: 'hs_eco_c_rural',
              name: '县乡地区',
              values: ['县城城区', '乡镇农村'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 0.35,
                hs_eco_s: 0.6,
                hs_eco_c: 1.35,
                hs_eco_d: 1.5,
                hs_eco_e: 1.3,
              },
            },
          ],
        },
        {
          id: 'hs_eco_edu',
          sourceWheelId: 'hs_father_edu',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_eco_e_hi',
              name: '高学历家庭(本/研)',
              values: [6, 7],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 1.8,
                hs_eco_s: 1.6,
                hs_eco_a: 1.5,
                hs_eco_d: 0.5,
                hs_eco_e: 0.5,
              },
            },
            {
              id: 'hs_eco_e_lo',
              name: '低学历家庭',
              values: [1, 2],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 0.4,
                hs_eco_c: 1.4,
                hs_eco_d: 1.6,
                hs_eco_e: 1.5,
              },
            },
          ],
        },
        {
          id: 'hs_eco_fbg',
          sourceWheelId: 'hs_family_bg',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_eco_fbg_hard',
              name: '高抚养负担/孤儿',
              values: ['孤儿', '弟弟妹妹众多', '留守家庭'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_eco_sss: 0.3,
                hs_eco_s: 0.5,
                hs_eco_c: 1.4,
                hs_eco_d: 1.6,
                hs_eco_e: 1.5,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_family_rel',
      name: '家庭关系',
      zone: '二、家庭与天赋属性',
      description: '受家庭背景影响，并向下影响情绪特点基调',
      mode: 'text',
      items: makeGrade7Items('hs_frel', [
        'SSS（神仙家庭）',
        'S（和谐友爱）',
        'A（寻常温馨）',
        'B（小有争执）',
        'C（冷漠疏离）',
        'D（冲突紧张）',
        'E（支离破碎）',
      ]),
      sourceColumnRules: [
        {
          id: 'hs_frel_fbg',
          sourceWheelId: 'hs_family_bg',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_frel_norm',
              name: '完整正常家庭',
              values: ['正常家庭'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_frel_sss: 1.6,
                hs_frel_s: 1.5,
                hs_frel_a: 1.4,
                hs_frel_e: 0.5,
              },
            },
            {
              id: 'hs_frel_strain',
              name: '重组/单亲/孤儿',
              values: ['重组家庭', '单亲家庭', '孤儿'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_frel_sss: 0.45,
                hs_frel_c: 1.5,
                hs_frel_d: 1.7,
                hs_frel_e: 1.8,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_iq',
      name: '智商',
      zone: '二、家庭与天赋属性',
      description: '决定数理科目与初中基础成绩的核心天赋',
      mode: 'text',
      items: makeGrade7Items('hs_iq'),
    },
    {
      id: 'hs_eq',
      name: '情商',
      zone: '二、家庭与天赋属性',
      description: '影响社交特点、班干部竞选、老师态度与校园恋情',
      mode: 'text',
      items: makeGrade7Items('hs_eq'),
    },
    {
      id: 'hs_memory',
      name: '记忆力',
      zone: '二、家庭与天赋属性',
      description: '影响语文、英语、生物、历史等背诵向科目表现',
      mode: 'text',
      items: makeGrade7Items('hs_mem'),
    },
    {
      id: 'hs_expression',
      name: '表达能力',
      zone: '二、家庭与天赋属性',
      description: '影响文科表达、社交主动性及文艺演出参与倾向',
      mode: 'text',
      items: makeGrade7Items('hs_exp'),
    },
    {
      id: 'hs_physique',
      name: '身体素质',
      zone: '二、家庭与天赋属性',
      description: '影响特长生潜质、校运会表现与考场发挥稳定性',
      mode: 'text',
      items: makeGrade7Items('hs_phy', [
        'SSS（铁人）',
        'S（强壮）',
        'A（健康）',
        'B（偶有小病）',
        'C（弱不禁风）',
        'D（医院常客）',
        'E（病痛缠身）',
      ]),
    },

    // =========================================================================
    // 三、性格与社交特征（5 盘）
    // =========================================================================
    {
      id: 'hs_mood_1',
      name: '情绪特点1',
      zone: '三、性格与社交特征',
      description: '主情绪底色，受 @家庭关系 与 @学籍 地域气候风土影响',
      mode: 'text',
      items: MOOD_LIST.map((label, idx) => ({
        id: `hs_mood1_${idx}`,
        label,
        value: label,
        weight: 1,
      })),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_mood1_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mood1_o_chill',
              name: '川渝滇琼松弛感',
              values: ['四川', '重庆', '云南', '海南'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mood1_10: 2.4, // 松弛
                hs_mood1_3: 1.8, // 乐观
                hs_mood1_8: 1.5, // 元气
                hs_mood1_0: 0.45, // 紧绷
              },
            },
            {
              id: 'hs_mood1_o_ne',
              name: '东北乐观爽朗',
              values: ['黑龙江', '吉林', '辽宁'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mood1_3: 1.9, // 乐观
                hs_mood1_8: 1.8, // 元气
                hs_mood1_5: 1.4, // 易怒
                hs_mood1_9: 0.55, // 抑郁
              },
            },
            {
              id: 'hs_mood1_o_exam',
              name: '高考高压大省',
              values: ['河北', '河南', '山东', '江苏', '安徽', '江西'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mood1_0: 1.8, // 紧绷
                hs_mood1_6: 1.35, // 敏感
                hs_mood1_10: 0.55, // 松弛
              },
            },
            {
              id: 'hs_mood1_o_jiangnan',
              name: '江南细腻文雅',
              values: ['浙江', '上海', '福建', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mood1_1: 1.5, // 多愁善感
                hs_mood1_10: 1.2, // 松弛
              },
            },
          ],
        },
        {
          id: 'hs_mood1_frel',
          sourceWheelId: 'hs_family_rel',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mood1_warm',
              name: '温暖家庭(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mood1_3: 1.8, // 乐观
                hs_mood1_8: 1.8, // 元气
                hs_mood1_10: 1.7, // 松弛
                hs_mood1_9: 0.4, // 抑郁
              },
            },
            {
              id: 'hs_mood1_tense',
              name: '紧张家庭(C/D/E)',
              values: [3, 2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mood1_0: 1.6, // 紧绷
                hs_mood1_4: 1.6, // 悲观
                hs_mood1_5: 1.5, // 易怒
                hs_mood1_6: 1.6, // 敏感
                hs_mood1_9: 1.8, // 抑郁
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_mood_2',
      name: '情绪特点2',
      zone: '三、性格与社交特征',
      description: '自动隐藏 @情绪特点1 已抽项，避免重复抽到同一性格',
      mode: 'text',
      items: MOOD_LIST.map((label, idx) => ({
        id: `hs_mood2_${idx}`,
        label,
        value: label,
        weightExpr: `@情绪特点1 == "${label}" ? 0 : 1`,
      })),
    },
    {
      id: 'hs_habit_1',
      name: '行为习惯1',
      zone: '三、性格与社交特征',
      description: '18 种校园日常行为标签，受 @学籍 风土人情与学风影响',
      mode: 'text',
      items: HABIT_LIST.map((label, idx) => ({
        id: `hs_hab1_${idx}`,
        label,
        value: label,
        weight: 1,
      })),
      sourceColumnRules: [
        {
          id: 'hs_hab1_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_hab1_o_juan',
              name: '超级内卷/做题大省',
              values: ['河北', '河南', '山东', '江苏', '安徽', '湖北', '湖南', '江西'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_hab1_11: 2.4, // 卷王
                hs_hab1_15: 1.9, // 劳模
                hs_hab1_2: 1.4, // 完美主义
                hs_hab1_10: 0.5, // 爱摆烂
              },
            },
            {
              id: 'hs_hab1_o_chill',
              name: '川渝滇琼巴适慢节奏',
              values: ['四川', '重庆', '云南', '海南'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_hab1_14: 1.7, // 摸鱼
                hs_hab1_17: 1.5, // 慢半拍
                hs_hab1_10: 1.4, // 爱摆烂
                hs_hab1_11: 0.55, // 卷王
              },
            },
            {
              id: 'hs_hab1_o_direct',
              name: '东北西北直爽急性子',
              values: ['黑龙江', '吉林', '辽宁', '陕西', '山西', '内蒙古', '新疆'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_hab1_16: 1.7, // 急性子
                hs_hab1_5: 1.6, // 嘴硬
                hs_hab1_6: 1.4, // 老好人
              },
            },
            {
              id: 'hs_hab1_o_prag',
              name: '粤闽港澳台务实精明',
              values: ['广东', '福建', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_hab1_12: 1.5, // 怕麻烦
                hs_hab1_15: 1.4, // 劳模
                hs_hab1_3: 0.6, // 空想派
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_habit_2',
      name: '行为习惯2',
      zone: '三、性格与社交特征',
      description: '自动隐藏 @行为习惯1 已抽项，防止行为标签撞车',
      mode: 'text',
      items: HABIT_LIST.map((label, idx) => ({
        id: `hs_hab2_${idx}`,
        label,
        value: label,
        weightExpr: `@行为习惯1 == "${label}" ? 0 : 1`,
      })),
    },
    {
      id: 'hs_social',
      name: '社交特点',
      zone: '三、性格与社交特征',
      description: '受 @学籍 地域社交风气、@情商 与 @表达能力 共同影响',
      mode: 'text',
      items: [
        { id: 'hs_soc_0', label: '社恐' },
        { id: 'hs_soc_1', label: '社牛' },
        { id: 'hs_soc_2', label: '慢热' },
        { id: 'hs_soc_3', label: '自来熟' },
        { id: 'hs_soc_4', label: '话痨' },
        { id: 'hs_soc_5', label: '闷骚' },
        { id: 'hs_soc_6', label: '高冷' },
        { id: 'hs_soc_7', label: '独行侠' },
        { id: 'hs_soc_8', label: '过度礼貌' },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_soc_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_soc_o_ne',
              name: '东北社牛圣地',
              values: ['黑龙江', '吉林', '辽宁'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_1: 2.8, // 社牛
                hs_soc_3: 2.4, // 自来熟
                hs_soc_4: 2.2, // 话痨
                hs_soc_0: 0.35, // 社恐
                hs_soc_6: 0.4, // 高冷
              },
            },
            {
              id: 'hs_soc_o_chat',
              name: '川渝京津爱侃大山',
              values: ['四川', '重庆', '天津', '北京'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_3: 2.0, // 自来熟
                hs_soc_4: 1.9, // 话痨
                hs_soc_1: 1.6, // 社牛
              },
            },
            {
              id: 'hs_soc_o_bound',
              name: '江浙沪港澳边界感',
              values: ['上海', '浙江', '江苏', '香港', '澳门'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_8: 2.0, // 过度礼貌
                hs_soc_2: 1.6, // 慢热
                hs_soc_6: 1.5, // 高冷
                hs_soc_7: 1.4, // 独行侠
                hs_soc_1: 0.6, // 社牛
              },
            },
            {
              id: 'hs_soc_o_warm',
              name: '山河两湖慢热内敛',
              values: ['山东', '河南', '河北', '山西', '湖南', '湖北'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_2: 1.5, // 慢热
                hs_soc_5: 1.5, // 闷骚
                hs_soc_8: 1.3, // 过度礼貌
              },
            },
          ],
        },
        {
          id: 'hs_soc_eq',
          sourceWheelId: 'hs_eq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_soc_eq_hi',
              name: '高情商(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_1: 1.8, // 社牛
                hs_soc_3: 1.7, // 自来熟
                hs_soc_0: 0.4, // 社恐
              },
            },
            {
              id: 'hs_soc_eq_lo',
              name: '低情商(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_0: 1.8, // 社恐
                hs_soc_7: 1.6, // 独行侠
                hs_soc_1: 0.45, // 社牛
              },
            },
          ],
        },
        {
          id: 'hs_soc_exp',
          sourceWheelId: 'hs_expression',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_soc_exp_hi',
              name: '表达出众(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_soc_1: 1.6,
                hs_soc_3: 1.5,
                hs_soc_4: 1.7, // 话痨
              },
            },
          ],
        },
      ],
    },

    // =========================================================================
    // 四、初升高与校园开局（14 盘）
    // =========================================================================
    {
      id: 'hs_middle_grade',
      name: '初中成绩水平',
      zone: '四、初升高与校园开局',
      description: '受 @智商、@记忆力 与 @行为习惯1 综合加成，决定中考去向',
      mode: 'text',
      items: makeGrade7Items('hs_mg'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_mg_iq',
          sourceWheelId: 'hs_iq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mg_iq_hi',
              name: '高智商(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mg_sss: 2.5,
                hs_mg_s: 2.0,
                hs_mg_a: 1.5,
                hs_mg_d: 0.4,
                hs_mg_e: 0.3,
              },
            },
            {
              id: 'hs_mg_iq_lo',
              name: '低智商(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mg_sss: 0.2,
                hs_mg_s: 0.4,
                hs_mg_d: 1.8,
                hs_mg_e: 2.0,
              },
            },
          ],
        },
        {
          id: 'hs_mg_mem',
          sourceWheelId: 'hs_memory',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mg_mem_hi',
              name: '强记忆(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mg_sss: 1.8,
                hs_mg_s: 1.6,
                hs_mg_a: 1.4,
              },
            },
          ],
        },
        {
          id: 'hs_mg_hab',
          sourceWheelId: 'hs_habit_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mg_hab_hard',
              name: '卷王/劳模/完美主义',
              values: ['卷王', '劳模', '完美主义'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mg_sss: 1.8,
                hs_mg_s: 1.6,
                hs_mg_a: 1.4,
                hs_mg_e: 0.4,
              },
            },
            {
              id: 'hs_mg_hab_sloth',
              name: '爱摆烂/摸鱼/拖延症',
              values: ['爱摆烂', '摸鱼', '拖延症'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_mg_sss: 0.4,
                hs_mg_s: 0.6,
                hs_mg_c: 1.4,
                hs_mg_d: 1.6,
                hs_mg_e: 1.7,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_school_tier',
      name: '高中学校水平',
      zone: '四、初升高与校园开局',
      description: '受 @初中成绩水平 与 @经济水平 联动；决定后续分班与高考基准线',
      mode: 'text',
      items: [
        { id: 'hs_st_5', label: '省级重点', value: 5, weight: 1.0, color: '#FF4D4F' },
        { id: 'hs_st_4', label: '市级重点', value: 4, weight: 3.0, color: '#FF9F1C' },
        { id: 'hs_st_3', label: '次级水平', value: 3, weight: 3.2, color: '#8CD741' },
        { id: 'hs_st_2', label: '一般水平', value: 2, weight: 3.3, color: '#10C469' },
        { id: 'hs_st_1', label: '差点没考上', value: 1, weight: 3.3, color: '#18C4D8' },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_st_mg',
          sourceWheelId: 'hs_middle_grade',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_st_mg_top',
              name: '顶尖(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_st_5: 3.5,
                hs_st_4: 2.0,
                hs_st_2: 0.25,
                hs_st_1: 0.1,
              },
            },
            {
              id: 'hs_st_mg_mid',
              name: '中上(A/B)',
              values: [5, 4],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_st_4: 1.6,
                hs_st_3: 1.4,
                hs_st_1: 0.4,
              },
            },
            {
              id: 'hs_st_mg_low',
              name: '待提升(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_st_5: 0.15,
                hs_st_4: 0.4,
                hs_st_2: 1.8,
                hs_st_1: 2.5,
              },
            },
          ],
        },
        {
          id: 'hs_st_eco',
          sourceWheelId: 'hs_economy',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_st_eco_rich',
              name: '优渥家境(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_st_5: 1.5,
                hs_st_4: 1.4,
                hs_st_1: 0.6,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_school_mode',
      name: '学校管理模式',
      zone: '四、初升高与校园开局',
      description: '受 @学籍 教育生态与 @高中学校水平 共同影响，联动到校/放学与恋情',
      mode: 'text',
      items: [
        { id: 'hs_sm_hengshui', label: '衡水模式', weight: 1.0 },
        { id: 'hs_sm_strict', label: '纪律严苛', weight: 1.0 },
        { id: 'hs_sm_balanced', label: '松紧有度', weight: 1.0 },
        { id: 'hs_sm_free', label: '自由轻松', weight: 1.0 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_sm_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sm_o_hs',
              name: '衡水模式/超级中学重镇',
              values: ['河北', '河南', '山东', '安徽', '江西', '江苏', '湖北', '湖南'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sm_hengshui: 3.2,
                hs_sm_strict: 2.0,
                hs_sm_free: 0.2,
              },
            },
            {
              id: 'hs_sm_o_free',
              name: '京沪港澳台素质教育',
              values: ['北京', '上海', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sm_free: 3.0,
                hs_sm_balanced: 2.0,
                hs_sm_hengshui: 0.12,
                hs_sm_strict: 0.45,
              },
            },
            {
              id: 'hs_sm_o_bal',
              name: '沿海与特色均衡区',
              values: ['浙江', '广东', '天津', '福建', '重庆', '四川'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sm_balanced: 1.6,
                hs_sm_free: 1.4,
                hs_sm_hengshui: 0.75,
              },
            },
            {
              id: 'hs_sm_o_strict',
              name: '严谨县中传统区',
              values: ['山西', '陕西', '甘肃', '广西', '贵州', '云南', '吉林', '黑龙江', '辽宁'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sm_strict: 1.6,
                hs_sm_hengshui: 1.35,
                hs_sm_free: 0.65,
              },
            },
          ],
        },
        {
          id: 'hs_sm_st',
          sourceWheelId: 'hs_school_tier',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sm_st_key',
              name: '省/市重点高中',
              values: [5, 4],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sm_hengshui: 1.7,
                hs_sm_strict: 1.4,
                hs_sm_free: 0.6,
              },
            },
            {
              id: 'hs_sm_st_gen',
              name: '普通/差点没考上',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sm_hengshui: 0.6,
                hs_sm_balanced: 1.3,
                hs_sm_free: 1.7,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_commute_dist',
      name: '家离学校距离',
      zone: '四、初升高与校园开局',
      description: '直接决定后续是否住校的权重倾向',
      mode: 'text',
      items: [
        { id: 'hs_cd_100m', label: '不到100m', weight: 0.6 },
        { id: 'hs_cd_1km', label: '1km以内', weight: 2.0 },
        { id: 'hs_cd_3km', label: '1-3km', weight: 2.8 },
        { id: 'hs_cd_10km', label: '3-10km', weight: 2.8 },
        { id: 'hs_cd_30km', label: '10-30km', weight: 2.2 },
        { id: 'hs_cd_far', label: '30km以外', weight: 2.0 },
      ],
    },
    {
      id: 'hs_boarding',
      name: '是否住校',
      zone: '四、初升高与校园开局',
      description: '受 @学籍 县中/走读生态、@家离学校距离 与 @学校管理模式 影响；走读隐藏住校违纪',
      mode: 'text',
      items: [
        { id: 'hs_bd_yes', label: '是', value: '是', weight: 3.5 },
        { id: 'hs_bd_no', label: '否', value: '否', weight: 6.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_bd_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_bd_o_board',
              name: '县中强寄宿大省',
              values: ['河北', '河南', '山东', '安徽', '江西', '湖南', '湖北', '广西', '贵州', '四川'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_bd_yes: 1.8, hs_bd_no: 0.65 },
            },
            {
              id: 'hs_bd_o_day',
              name: '大都市高走读区',
              values: ['北京', '上海', '天津', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_bd_yes: 0.35, hs_bd_no: 1.9 },
            },
          ],
        },
        {
          id: 'hs_bd_dist',
          sourceWheelId: 'hs_commute_dist',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_bd_near',
              name: '极近(1km以内)',
              values: ['不到100m', '1km以内'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_bd_yes: 0.3, hs_bd_no: 2.0 },
            },
            {
              id: 'hs_bd_far',
              name: '较远(10km以外)',
              values: ['10-30km', '30km以外'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_bd_yes: 3.0, hs_bd_no: 0.35 },
            },
          ],
        },
        {
          id: 'hs_bd_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_bd_heng',
              name: '衡水模式强寄宿',
              values: ['衡水模式'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_bd_yes: 2.2, hs_bd_no: 0.5 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_key_class',
      name: '是否进入重点班',
      zone: '四、初升高与校园开局',
      description: '受 @初中成绩水平 影响，并为后续大考提供分班增益',
      mode: 'text',
      items: [
        { id: 'hs_kc_yes', label: '是', value: '是', weight: 2.0 },
        { id: 'hs_kc_no', label: '否', value: '否', weight: 8.0 },
      ],
      sourceColumnRules: [
        {
          id: 'hs_kc_mg',
          sourceWheelId: 'hs_middle_grade',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_kc_top',
              name: '尖子生(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_kc_yes: 3.2, hs_kc_no: 0.45 },
            },
            {
              id: 'hs_kc_low',
              name: '待提升(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: { hs_kc_yes: 0.2, hs_kc_no: 1.6 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_homeroom_subj',
      name: '班主任教什么',
      zone: '四、初升高与校园开局',
      description: '9 门学科（语数英主科权重略高）',
      mode: 'text',
      items: SUBJECT_9.map((s) => ({
        id: `hs_hr_${s.key}`,
        label: s.label,
        value: s.label,
        weight: s.baseWeight,
      })),
    },
    {
      id: 'hs_specialty_yn',
      name: '是否为特长生',
      zone: '四、初升高与校园开局',
      description: '抽中「是」跳入特长生支线，抽中「否」自动跳过',
      mode: 'text',
      items: [
        {
          id: 'hs_spy_yes',
          label: '是',
          value: '是',
          weight: 1.5,
          jumpToWheelId: 'hs_specialty_type',
        },
        { id: 'hs_spy_no', label: '否', value: '否', weight: 8.5 },
      ],
    },
    {
      id: 'hs_specialty_type',
      name: '特长生类型',
      zone: '四、初升高与校园开局',
      description: '支线：确定艺体/竞赛专长方向（身体素质强更易偏向体育）',
      mode: 'text',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_specialty_score',
      items: [
        { id: 'hs_spt_sports', label: '体育', weight: 1 },
        { id: 'hs_spt_art', label: '美术', weight: 1 },
        { id: 'hs_spt_music', label: '音乐', weight: 1 },
        { id: 'hs_spt_dance', label: '舞蹈', weight: 1 },
        { id: 'hs_spt_host', label: '播音主持', weight: 1 },
        { id: 'hs_spt_olympiad', label: '信息竞赛/书法', weight: 1 },
      ],
      sourceColumnRules: [
        {
          id: 'hs_spt_phy',
          sourceWheelId: 'hs_physique',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_spt_phy_hi',
              name: '体格强健(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spt_sports: 2.5, hs_spt_dance: 1.4 },
            },
            {
              id: 'hs_spt_phy_lo',
              name: '体质偏弱(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spt_sports: 0.2, hs_spt_art: 1.5, hs_spt_olympiad: 1.5 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_specialty_score',
      name: '特长专业分数水平',
      zone: '四、初升高与校园开局',
      description: '支线：受 @身体素质 与 @智商 影响，抽完自动回到主线',
      mode: 'text',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_pre_cadre_yn',
      items: makeGrade7Items('hs_sps'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_sps_phy',
          sourceWheelId: 'hs_physique',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sps_phy_hi',
              name: '体质强健(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_sps_sss: 2.0, hs_sps_s: 1.6, hs_sps_a: 1.3 },
            },
          ],
        },
        {
          id: 'hs_sps_iq',
          sourceWheelId: 'hs_iq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sps_iq_hi',
              name: '高悟性(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_sps_sss: 1.8, hs_sps_s: 1.5 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_pre_cadre_yn',
      name: '选科前竞选班干部',
      zone: '四、初升高与校园开局',
      description: '受 @社交特点 与 @情商 影响；抽中「是」跳入职务选择',
      mode: 'text',
      items: [
        {
          id: 'hs_prec_y',
          label: '是',
          value: '是',
          weight: 3.0,
          jumpToWheelId: 'hs_pre_cadre_role',
        },
        { id: 'hs_prec_n', label: '否', value: '否', weight: 7.0 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_prec_soc',
          sourceWheelId: 'hs_social',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_prec_soc_ext',
              name: '社牛/自来熟/话痨',
              values: ['社牛', '自来熟', '话痨'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_prec_y: 2.0, hs_prec_n: 0.7 },
            },
            {
              id: 'hs_prec_soc_int',
              name: '社恐/独行侠',
              values: ['社恐', '独行侠'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_prec_y: 0.35, hs_prec_n: 1.5 },
            },
          ],
        },
        {
          id: 'hs_prec_eq',
          sourceWheelId: 'hs_eq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_prec_eq_hi',
              name: '高情商(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_prec_y: 1.6 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_pre_cadre_role',
      name: '选科前班干部',
      zone: '四、初升高与校园开局',
      description: '支线：8 大班委职务',
      mode: 'text',
      isBranchOnly: true,
      items: CADRE_ROLES.map((role, idx) => ({
        id: `hs_precr_${idx}`,
        label: role,
        value: role,
        weight: 1,
      })),
    },
    {
      id: 'hs_pre_rep_yn',
      name: '选科前竞选课代表',
      zone: '四、初升高与校园开局',
      description: '受 @初中成绩水平 影响；抽中「是」跳入科目选择',
      mode: 'text',
      items: [
        {
          id: 'hs_prer_y',
          label: '是',
          value: '是',
          weight: 3.0,
          jumpToWheelId: 'hs_pre_rep_subj',
        },
        { id: 'hs_prer_n', label: '否', value: '否', weight: 7.0 },
      ],
      sourceColumnRules: [
        {
          id: 'hs_prer_mg',
          sourceWheelId: 'hs_middle_grade',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_prer_mg_hi',
              name: '成绩优异(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_prer_y: 2.0, hs_prer_n: 0.7 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_pre_rep_subj',
      name: '选科前课代表',
      zone: '四、初升高与校园开局',
      description: '支线：高一全科 9 选 1',
      mode: 'text',
      isBranchOnly: true,
      items: SUBJECT_9.map((s) => ({
        id: `hs_prers_${s.key}`,
        label: s.label,
        value: s.label,
        weight: 1,
      })),
    },

    // =========================================================================
    // 五、高一选科前成绩与 3+1+2 选科（15 盘）
    // =========================================================================
    {
      id: 'hs_pre_math',
      name: '选科前数学',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '150 分制（高一分水岭），受 @初中成绩水平 与 @智商 影响',
      mode: 'text',
      items: make150ScoreItems('hs_pm'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pm', 150, 'hs_iq', '智商'),
    },
    {
      id: 'hs_pre_chinese',
      name: '选科前语文',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '150 分制，受 @初中成绩水平 与 @表达能力 影响',
      mode: 'text',
      items: make150ScoreItems('hs_pc'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pc', 150, 'hs_expression', '表达能力'),
    },
    {
      id: 'hs_pre_english',
      name: '选科前英语',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '150 分制，受 @初中成绩水平 与 @记忆力 影响',
      mode: 'text',
      items: make150ScoreItems('hs_pe'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pe', 150, 'hs_memory', '记忆力'),
    },
    {
      id: 'hs_pre_physics',
      name: '选科前物理',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '100 分制，受 @初中成绩水平 与 @智商 影响，并直接左右选科方向',
      mode: 'text',
      items: make100ScoreItems('hs_pp'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pp', 100, 'hs_iq', '智商'),
    },
    {
      id: 'hs_pre_chem',
      name: '选科前化学',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '100 分制，受 @初中成绩水平 与 @智商 影响',
      mode: 'text',
      items: make100ScoreItems('hs_pch'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pch', 100, 'hs_iq', '智商'),
    },
    {
      id: 'hs_pre_bio',
      name: '选科前生物',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '100 分制，受 @初中成绩水平 与 @记忆力 影响',
      mode: 'text',
      items: make100ScoreItems('hs_pb'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pb', 100, 'hs_memory', '记忆力'),
    },
    {
      id: 'hs_pre_history',
      name: '选科前历史',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '100 分制，受 @初中成绩水平 与 @记忆力 影响，并直接左右选科方向',
      mode: 'text',
      items: make100ScoreItems('hs_ph'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_ph', 100, 'hs_memory', '记忆力'),
    },
    {
      id: 'hs_pre_geo',
      name: '选科前地理',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '100 分制，受 @初中成绩水平 与 @智商 影响',
      mode: 'text',
      items: make100ScoreItems('hs_pg'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_pg', 100, 'hs_iq', '智商'),
    },
    {
      id: 'hs_pre_politics',
      name: '选科前政治',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '100 分制，受 @初中成绩水平 与 @表达能力 影响',
      mode: 'text',
      items: make100ScoreItems('hs_ppo'),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: makePreSubjectRules('hs_ppo', 100, 'hs_expression', '表达能力'),
    },
    {
      id: 'hs_track',
      name: '选科方向',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '3+1+2 首选科目：根据 @选科前物理 与 @选科前历史 分差指数加权，结合 @学籍 传统',
      mode: 'text',
      items: [
        {
          id: 'hs_trk_phy',
          label: '物理方向',
          value: '物理方向',
          color: '#D93848',
          weightExpr:
            '@选科前物理 > 0 && @选科前历史 > 0 ? max(0.6, 5 * exp((@选科前物理 - @选科前历史) * 0.035)) : 5',
        },
        {
          id: 'hs_trk_his',
          label: '历史方向',
          value: '历史方向',
          color: '#F59E0B',
          weightExpr:
            '@选科前物理 > 0 && @选科前历史 > 0 ? max(0.6, 1.4 * exp((@选科前历史 - @选科前物理) * 0.035)) : 1.4',
        },
      ],
      sourceColumnRules: [
        {
          id: 'hs_trk_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_trk_o_phy',
              name: '理工物理强省',
              values: ['山东', '河北', '河南', '湖北', '湖南', '浙江', '江苏', '辽宁', '吉林', '黑龙江'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_trk_phy: 1.35 },
            },
            {
              id: 'hs_trk_o_his',
              name: '人文偏文比例较高地区',
              values: ['北京', '上海', '广东', '四川', '重庆', '云南', '广西', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_trk_his: 1.45 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_combo',
      name: '选科组合',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '自动隐藏非 @选科方向 组合，并按 @选科前化学 / 生物 / 地理 / 政治 成绩优劣加权',
      mode: 'text',
      items: [
        {
          id: 'hs_cmb_whs',
          label: '物化生',
          weightExpr: makeComboExpr('物理方向', '选科前化学', '选科前生物', 4.5),
        },
        {
          id: 'hs_cmb_whd',
          label: '物化地',
          weightExpr: makeComboExpr('物理方向', '选科前化学', '选科前地理', 3.2),
        },
        {
          id: 'hs_cmb_whz',
          label: '物化政',
          weightExpr: makeComboExpr('物理方向', '选科前化学', '选科前政治', 2.0),
        },
        {
          id: 'hs_cmb_wsd',
          label: '物生地',
          weightExpr: makeComboExpr('物理方向', '选科前生物', '选科前地理', 1.4),
        },
        {
          id: 'hs_cmb_wsz',
          label: '物生政',
          weightExpr: makeComboExpr('物理方向', '选科前生物', '选科前政治', 0.9),
        },
        {
          id: 'hs_cmb_wzd',
          label: '物政地',
          weightExpr: makeComboExpr('物理方向', '选科前政治', '选科前地理', 0.7),
        },
        {
          id: 'hs_cmb_lzd',
          label: '历政地',
          weightExpr: makeComboExpr('历史方向', '选科前政治', '选科前地理', 6.0),
        },
        {
          id: 'hs_cmb_lzs',
          label: '历政生',
          weightExpr: makeComboExpr('历史方向', '选科前政治', '选科前生物', 1.5),
        },
        {
          id: 'hs_cmb_lzh',
          label: '历政化',
          weightExpr: makeComboExpr('历史方向', '选科前政治', '选科前化学', 1.1),
        },
        {
          id: 'hs_cmb_lds',
          label: '历地生',
          weightExpr: makeComboExpr('历史方向', '选科前地理', '选科前生物', 1.0),
        },
        {
          id: 'hs_cmb_ldh',
          label: '历地化',
          weightExpr: makeComboExpr('历史方向', '选科前地理', '选科前化学', 0.8),
        },
        {
          id: 'hs_cmb_lhs',
          label: '历化生',
          weightExpr: makeComboExpr('历史方向', '选科前化学', '选科前生物', 0.5),
        },
      ],
    },
    {
      id: 'hs_post_cadre_yn',
      name: '选科后竞选班干部',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '分班后的新班委竞选，抽中「是」跳入职务盘',
      mode: 'text',
      items: [
        {
          id: 'hs_postc_y',
          label: '是',
          value: '是',
          weight: 3.0,
          jumpToWheelId: 'hs_post_cadre_role',
        },
        { id: 'hs_postc_n', label: '否', value: '否', weight: 7.0 },
      ],
    },
    {
      id: 'hs_post_cadre_role',
      name: '选科后班干部',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '支线：分班后的班委职务',
      mode: 'text',
      isBranchOnly: true,
      items: CADRE_ROLES.map((role, idx) => ({
        id: `hs_postcr_${idx}`,
        label: role,
        value: role,
        weight: 1,
      })),
    },
    {
      id: 'hs_post_rep_yn',
      name: '选科后竞选课代表',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '抽中「是」跳入课代表科目盘（自动排除未选科目）',
      mode: 'text',
      items: [
        {
          id: 'hs_postr_y',
          label: '是',
          value: '是',
          weight: 3.0,
          jumpToWheelId: 'hs_post_rep_subj',
        },
        { id: 'hs_postr_n', label: '否', value: '否', weight: 7.0 },
      ],
    },
    {
      id: 'hs_post_rep_subj',
      name: '选科后课代表',
      zone: '五、高一选科前成绩与3+1+2选科',
      description: '支线：自动隐藏 @选科组合 中未选择的科目，无需手动重抽',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 'hs_postrs_cn', label: '语文', weight: 1 },
        { id: 'hs_postrs_ma', label: '数学', weight: 1 },
        { id: 'hs_postrs_en', label: '英语', weight: 1 },
        {
          id: 'hs_postrs_ph',
          label: '物理',
          weightExpr:
            '@选科组合 == "" ? (@选科方向 == "历史方向" ? 0 : 1) : (contains(@选科组合, "物") ? 1 : 0)',
        },
        {
          id: 'hs_postrs_ch',
          label: '化学',
          weightExpr: '@选科组合 == "" || contains(@选科组合, "化") ? 1 : 0',
        },
        {
          id: 'hs_postrs_bi',
          label: '生物',
          weightExpr: '@选科组合 == "" || contains(@选科组合, "生") ? 1 : 0',
        },
        {
          id: 'hs_postrs_hi',
          label: '历史',
          weightExpr:
            '@选科组合 == "" ? (@选科方向 == "物理方向" ? 0 : 1) : (contains(@选科组合, "历") ? 1 : 0)',
        },
        {
          id: 'hs_postrs_ge',
          label: '地理',
          weightExpr: '@选科组合 == "" || contains(@选科组合, "地") ? 1 : 0',
        },
        {
          id: 'hs_postrs_po',
          label: '政治',
          weightExpr: '@选科组合 == "" || contains(@选科组合, "政") ? 1 : 0',
        },
      ],
    },

    // =========================================================================
    // 六、作息与校园生活（17 盘）
    // =========================================================================
    {
      id: 'hs_school_start',
      name: '学校规定到校时间',
      zone: '六、作息与校园生活',
      description: '6:00~8:00 时刻分布，随 @学校管理模式 与 @学籍 地域/时差动态平移',
      mode: 'numeric',
      numeric: {
        start: 360,
        end: 480,
        step: 20,
        valueLabels: {
          '360': '6:00',
          '380': '6:20',
          '400': '6:40',
          '420': '7:00',
          '440': '7:20',
          '460': '7:40',
          '480': '8:00',
        },
      },
      distribution: {
        type: 'normal',
        center: 410,
        spread: 36,
      },
      sourceColumnRules: [
        {
          id: 'hs_ss_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ss_o_early',
              name: '早起卷王省(-35分)',
              values: ['河北', '河南', '山东', '江苏', '安徽', '江西', '湖北', '湖南'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -35 },
            },
            {
              id: 'hs_ss_o_late',
              name: '京沪港澳台较晚(+50分)',
              values: ['北京', '上海', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 50 },
            },
            {
              id: 'hs_ss_o_tz',
              name: '新藏地理时差(+65分)',
              values: ['新疆', '西藏'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 65 },
            },
            {
              id: 'hs_ss_o_south',
              name: '华南西南偏晚(+20分)',
              values: ['广东', '海南', '福建', '云南'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 20 },
            },
          ],
        },
        {
          id: 'hs_ss_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ss_m_hs',
              name: '衡水模式早到',
              values: ['衡水模式'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -45 },
            },
            {
              id: 'hs_ss_m_strict',
              name: '纪律严苛早到',
              values: ['纪律严苛'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -20 },
            },
            {
              id: 'hs_ss_m_free',
              name: '自由轻松晚到',
              values: ['自由轻松'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 45 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_wake_time',
      name: '自己起床时间',
      zone: '六、作息与校园生活',
      description: '自动隐藏晚于或等于 @学校规定到校时间 的时间，无需重抽',
      mode: 'text',
      items: [
        { id: 'hs_wt_0330', label: '3:30', value: 210 },
        { id: 'hs_wt_0400', label: '4:00', value: 240 },
        { id: 'hs_wt_0430', label: '4:30', value: 270 },
        { id: 'hs_wt_0450', label: '4:50', value: 290 },
        { id: 'hs_wt_0510', label: '5:10', value: 310 },
        { id: 'hs_wt_0530', label: '5:30', value: 330 },
        { id: 'hs_wt_0550', label: '5:50', value: 350 },
        { id: 'hs_wt_0610', label: '6:10', value: 370 },
        { id: 'hs_wt_0630', label: '6:30', value: 390 },
        { id: 'hs_wt_0650', label: '6:50', value: 410 },
        { id: 'hs_wt_0710', label: '7:10', value: 430 },
        { id: 'hs_wt_0730', label: '7:30', value: 450 },
      ].map((item) => ({
        ...item,
        weightExpr:
          '(@学校规定到校时间 > 0 && x >= @学校规定到校时间) ? 0 : exp(-0.5 * ((x - (@学校规定到校时间 > 0 ? @学校规定到校时间 - (@是否住校 == "是" ? 40 : 65) : 340)) / 50) ^ 2)',
      })),
    },
    {
      id: 'hs_evening_study',
      name: '是否有晚自习',
      zone: '六、作息与校园生活',
      description: '受 @学校管理模式、@高中学校水平、@学籍 与 @是否住校 影响，决定傍晚还是深夜放学',
      mode: 'text',
      items: [
        { id: 'hs_es_yes', label: '是', value: '是', weight: 6.5 },
        { id: 'hs_es_no', label: '否', value: '否', weight: 3.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_es_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_es_m_strict',
              name: '衡水/严苛强制晚自习',
              values: ['衡水模式', '纪律严苛'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 4.0, hs_es_no: 0.08 },
            },
            {
              id: 'hs_es_m_bal',
              name: '松紧有度',
              values: ['松紧有度'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 1.2, hs_es_no: 1.1 },
            },
            {
              id: 'hs_es_m_free',
              name: '自由轻松多无晚自习',
              values: ['自由轻松'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 0.25, hs_es_no: 3.5 },
            },
          ],
        },
        {
          id: 'hs_es_tier',
          sourceWheelId: 'hs_school_tier',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_es_t_key',
              name: '省/市重点',
              values: [5, 4],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 1.5, hs_es_no: 0.7 },
            },
            {
              id: 'hs_es_t_gen',
              name: '一般/差点没考上',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 0.65, hs_es_no: 1.8 },
            },
          ],
        },
        {
          id: 'hs_es_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_es_o_juan',
              name: '卷王大省普遍晚自习',
              values: ['河北', '河南', '山东', '江苏', '安徽', '江西', '湖北', '湖南'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 2.5, hs_es_no: 0.3 },
            },
            {
              id: 'hs_es_o_free',
              name: '京沪港澳台多下午放学',
              values: ['北京', '上海', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 0.25, hs_es_no: 3.2 },
            },
          ],
        },
        {
          id: 'hs_es_board',
          sourceWheelId: 'hs_boarding',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_es_b_yes',
              name: '住校生',
              values: ['是'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 2.4, hs_es_no: 0.35 },
            },
            {
              id: 'hs_es_b_no',
              name: '走读生',
              values: ['否'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_es_yes: 0.8, hs_es_no: 1.4 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_school_end',
      name: '放学时间',
      zone: '六、作息与校园生活',
      description: '随 @是否有晚自习 在 16:00-19:00 与 21:00-23:00 间切换，并受 @学籍 时差与 @学校管理模式 影响',
      mode: 'numeric',
      numeric: {
        start: 960,
        end: 1380,
        step: 30,
        startExpr: '@是否有晚自习 == "否" ? 960 : (@是否有晚自习 == "是" ? 1260 : 960)',
        endExpr: '@是否有晚自习 == "否" ? 1140 : 1380',
        valueLabels: {
          '960': '16:00',
          '990': '16:30',
          '1020': '17:00',
          '1050': '17:30',
          '1080': '18:00',
          '1110': '18:30',
          '1140': '19:00',
          '1170': '19:30',
          '1200': '20:00',
          '1230': '20:30',
          '1260': '21:00',
          '1290': '21:30',
          '1320': '22:00',
          '1350': '22:30',
          '1380': '23:00',
        },
      },
      distribution: {
        type: 'normal',
        centerExpr: '@是否有晚自习 == "否" ? 1050 : 1320',
        spread: 45,
      },
      sourceColumnRules: [
        {
          id: 'hs_se_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_se_o_late',
              name: '深夜晚自习大省(+25分)',
              values: ['河北', '河南', '山东', '江苏', '安徽', '江西', '湖北', '湖南'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 25 },
            },
            {
              id: 'hs_se_o_early',
              name: '京沪港澳台早放(-35分)',
              values: ['北京', '上海', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -35 },
            },
            {
              id: 'hs_se_o_tz',
              name: '新藏时差晚放(+25分)',
              values: ['新疆', '西藏'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 25 },
            },
          ],
        },
        {
          id: 'hs_se_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_se_m_hs',
              name: '衡水模式晚放',
              values: ['衡水模式'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 30 },
            },
            {
              id: 'hs_se_m_free',
              name: '自由轻松早放',
              values: ['自由轻松'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -30 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_sleep_time',
      name: '一般入睡时间',
      zone: '六、作息与校园生活',
      description: '动态起始值自动排除早于 @放学时间 的时刻，卷王/拖延症更易晚睡',
      mode: 'numeric',
      numeric: {
        start: 1260,
        end: 1560,
        step: 30,
        startExpr: '@放学时间 > 0 ? max(1260, @放学时间) : 1260',
        valueLabels: {
          '1260': '21:00',
          '1290': '21:30',
          '1320': '22:00',
          '1350': '22:30',
          '1380': '23:00',
          '1410': '23:30',
          '1440': '0:00',
          '1470': '0:30',
          '1500': '1:00',
          '1530': '1:30',
          '1560': '2:00',
        },
      },
      distribution: {
        type: 'normal',
        center: 1410,
        spread: 75,
      },
      sourceColumnRules: [
        {
          id: 'hs_slp_hab',
          sourceWheelId: 'hs_habit_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_slp_night',
              name: '熬夜倾向(卷王/拖延症)',
              values: ['卷王', '拖延症'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 45 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_sports_yn',
      name: '是否报名校运会',
      zone: '六、作息与校园生活',
      description: '受 @学籍 体育氛围、@身体素质 与 @特长生类型 影响；抽中「是」跳入校运会支线',
      mode: 'text',
      items: [
        {
          id: 'hs_spy_y',
          label: '是',
          value: '是',
          weight: 3.3,
          jumpToWheelId: 'hs_sports_event',
        },
        { id: 'hs_spy_n', label: '否', value: '否', weight: 6.7 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_sp_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sp_o_strong',
              name: '体育强省/社团活跃',
              values: ['辽宁', '黑龙江', '吉林', '山东', '内蒙古', '广东', '北京', '上海'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spy_y: 1.45 },
            },
            {
              id: 'hs_sp_o_exam',
              name: '应试压缩体育课',
              values: ['河北', '河南', '安徽', '江西'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spy_y: 0.65, hs_spy_n: 1.25 },
            },
          ],
        },
        {
          id: 'hs_sp_phy',
          sourceWheelId: 'hs_physique',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sp_phy_hi',
              name: '身体强健(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spy_y: 1.8, hs_spy_n: 0.7 },
            },
            {
              id: 'hs_sp_phy_lo',
              name: '体弱多病(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spy_y: 0.25, hs_spy_n: 1.6 },
            },
          ],
        },
        {
          id: 'hs_sp_spt',
          sourceWheelId: 'hs_specialty_type',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sp_spt_sport',
              name: '体育特长生',
              values: ['体育'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_spy_y: 3.0, hs_spy_n: 0.2 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_sports_event',
      name: '校运会报名项目',
      zone: '六、作息与校园生活',
      description: '支线：9 大经典田径项目',
      mode: 'text',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_sports_count',
      items: [
        '100m',
        '200m',
        '400m',
        '800m',
        '1500m',
        '3000m',
        '铅球',
        '跳高',
        '跳远',
      ].map((ev, idx) => ({
        id: `hs_spev_${idx}`,
        label: ev,
        value: ev,
        weight: 1,
      })),
    },
    {
      id: 'hs_sports_count',
      name: '校运会参加次数',
      zone: '六、作息与校园生活',
      description: '支线：1~3 次（若参加多次可在名次盘连续抽取记录）',
      mode: 'numeric',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_sports_rank',
      numeric: { start: 1, end: 3, step: 1, unit: '次' },
      distribution: { type: 'uniform' },
    },
    {
      id: 'hs_sports_rank',
      name: '校运会获得名次',
      zone: '六、作息与校园生活',
      description: '支线：受 @身体素质 影响，体魄强健夺牌概率显著上升',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 'hs_spr_1', label: '冠军', weight: 1.0 },
        { id: 'hs_spr_2', label: '亚军', weight: 1.3 },
        { id: 'hs_spr_3', label: '季军', weight: 1.4 },
        { id: 'hs_spr_45', label: '4-5名', weight: 2.2 },
        { id: 'hs_spr_68', label: '6-8名', weight: 2.6 },
        { id: 'hs_spr_none', label: '未进决赛', weight: 4.0 },
      ],
      sourceColumnRules: [
        {
          id: 'hs_spr_phy',
          sourceWheelId: 'hs_physique',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_spr_phy_hi',
              name: '体魄强健(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_spr_1: 2.6,
                hs_spr_2: 2.2,
                hs_spr_3: 1.8,
                hs_spr_none: 0.4,
              },
            },
            {
              id: 'hs_spr_phy_lo',
              name: '体质偏弱(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_spr_1: 0.25,
                hs_spr_2: 0.4,
                hs_spr_none: 2.0,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_art_yn',
      name: '是否参与文艺活动',
      zone: '六、作息与校园生活',
      description: '受 @学籍 文艺社团氛围、@表达能力 与 @特长生类型 影响；抽中「是」跳入文艺支线',
      mode: 'text',
      items: [
        {
          id: 'hs_ary_y',
          label: '是',
          value: '是',
          weight: 3.3,
          jumpToWheelId: 'hs_art_type',
        },
        { id: 'hs_ary_n', label: '否', value: '否', weight: 6.7 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_ar_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ar_o_active',
              name: '能歌善舞/社团活跃',
              values: ['新疆', '西藏', '云南', '内蒙古', '北京', '上海', '香港', '澳门', '台湾', '四川', '重庆'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ary_y: 1.8, hs_ary_n: 0.7 },
            },
            {
              id: 'hs_ar_o_exam',
              name: '应试砍社团重镇',
              values: ['河北', '河南', '山东', '安徽', '江西'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ary_y: 0.55, hs_ary_n: 1.35 },
            },
          ],
        },
        {
          id: 'hs_ar_exp',
          sourceWheelId: 'hs_expression',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ar_exp_hi',
              name: '表达出色(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ary_y: 1.8, hs_ary_n: 0.7 },
            },
          ],
        },
        {
          id: 'hs_ar_spt',
          sourceWheelId: 'hs_specialty_type',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ar_spt_art',
              name: '文艺类特长生',
              values: ['音乐', '舞蹈', '播音主持'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ary_y: 2.8, hs_ary_n: 0.3 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_art_type',
      name: '文艺活动类型',
      zone: '六、作息与校园生活',
      description: '支线：文艺演出类别',
      mode: 'text',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_art_award',
      items: [
        { id: 'hs_art_t0', label: '歌唱演出', weight: 1 },
        { id: 'hs_art_t1', label: '舞蹈表演', weight: 1 },
        { id: 'hs_art_t2', label: '器乐演奏', weight: 1 },
        { id: 'hs_art_t3', label: '朗诵/主持/小品', weight: 1 },
      ],
    },
    {
      id: 'hs_art_award',
      name: '文艺活动奖项',
      zone: '六、作息与校园生活',
      description: '支线：文艺展演获奖情况',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 'hs_ara_1', label: '一等奖', weight: 1.0 },
        { id: 'hs_ara_2', label: '二等奖', weight: 1.6 },
        { id: 'hs_ara_3', label: '三等奖', weight: 2.2 },
        { id: 'hs_ara_ex', label: '优秀奖', weight: 2.4 },
        { id: 'hs_ara_part', label: '参与奖', weight: 2.5 },
        { id: 'hs_ara_none', label: '未获奖', weight: 2.8 },
      ],
    },
    {
      id: 'hs_friends_count',
      name: '有多少个朋友',
      zone: '六、作息与校园生活',
      description: '受 @社交特点 与 @情商 影响；若抽中 0 个则自动跳过挚友盘',
      mode: 'text',
      items: [
        {
          id: 'hs_fc_0',
          label: '0',
          value: 0,
          weight: 1.2,
          jumpToWheelId: 'hs_love_yn',
        },
        { id: 'hs_fc_1', label: '1', value: 1, weight: 2.5 },
        { id: 'hs_fc_2', label: '2', value: 2, weight: 2.8 },
        { id: 'hs_fc_3', label: '3', value: 3, weight: 2.6 },
        { id: 'hs_fc_many', label: '一大群', value: 6, weight: 1.4 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_fc_soc',
          sourceWheelId: 'hs_social',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_fc_soc_ext',
              name: '社牛/自来熟/话痨',
              values: ['社牛', '自来熟', '话痨'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_fc_0: 0.2,
                hs_fc_3: 1.6,
                hs_fc_many: 2.8,
              },
            },
            {
              id: 'hs_fc_soc_int',
              name: '社恐/独行侠/高冷',
              values: ['社恐', '独行侠', '高冷'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_fc_0: 2.6,
                hs_fc_1: 1.5,
                hs_fc_many: 0.25,
              },
            },
          ],
        },
        {
          id: 'hs_fc_eq',
          sourceWheelId: 'hs_eq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_fc_eq_hi',
              name: '高情商(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_fc_many: 1.8, hs_fc_0: 0.4 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_best_friend_rel',
      name: '和最好朋友的关系',
      zone: '六、作息与校园生活',
      description: '5 种挚友相处状态（0 个朋友时已由上一盘自动跳过）',
      mode: 'text',
      items: [
        { id: 'hs_bfr_0', label: '生死之交/挚友', weight: 2.0 },
        { id: 'hs_bfr_1', label: '学业互助搭子', weight: 2.8 },
        { id: 'hs_bfr_2', label: '干饭逛街搭子', weight: 2.8 },
        { id: 'hs_bfr_3', label: '表面塑料友情', weight: 1.4 },
        { id: 'hs_bfr_4', label: '毕业渐行渐远', weight: 1.8 },
      ],
    },
    {
      id: 'hs_love_yn',
      name: '是否谈过恋爱',
      zone: '六、作息与校园生活',
      description: '受 @外貌、@情商 与 @学校管理模式 影响；抽中「否」将隐藏早恋处分',
      mode: 'text',
      items: [
        {
          id: 'hs_ly_y',
          label: '是',
          value: '是',
          weight: 1.5,
          jumpToWheelId: 'hs_love_count',
        },
        { id: 'hs_ly_n', label: '否', value: '否', weight: 8.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_ly_app',
          sourceWheelId: 'hs_appearance',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ly_app_hi',
              name: '出众外貌(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ly_y: 2.2, hs_ly_n: 0.7 },
            },
          ],
        },
        {
          id: 'hs_ly_eq',
          sourceWheelId: 'hs_eq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ly_eq_hi',
              name: '高情商(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ly_y: 1.7 },
            },
          ],
        },
        {
          id: 'hs_ly_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ly_m_strict',
              name: '高压严管模式',
              values: ['衡水模式', '纪律严苛'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ly_y: 0.55 },
            },
            {
              id: 'hs_ly_m_free',
              name: '自由轻松模式',
              values: ['自由轻松'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ly_y: 1.6 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_love_count',
      name: '谈过几次恋爱',
      zone: '六、作息与校园生活',
      description: '支线：高中恋情次数分布',
      mode: 'text',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_love_ending',
      items: [
        { id: 'hs_lc_1', label: '1', value: 1, weight: 6.0 },
        { id: 'hs_lc_2', label: '2', value: 2, weight: 2.0 },
        { id: 'hs_lc_3', label: '3', value: 3, weight: 1.1 },
        { id: 'hs_lc_4', label: '4', value: 4, weight: 0.6 },
        { id: 'hs_lc_5', label: '5个及以上', value: 5, weight: 0.3 },
      ],
    },
    {
      id: 'hs_love_ending',
      name: '毕业后是否修成正果',
      zone: '六、作息与校园生活',
      description: '支线：校园恋情结局',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 'hs_le_y', label: '是', value: '是', weight: 3.8 },
        { id: 'hs_le_n', label: '否', value: '否', weight: 6.2 },
      ],
    },

    // =========================================================================
    // 七、日常学习与奖惩（9 盘）
    // =========================================================================
    {
      id: 'hs_teacher_att',
      name: '老师对你的态度',
      zone: '七、日常学习与奖惩',
      description: '受 @初中成绩水平 与 @情商 影响，并反哺高三模考状态',
      mode: 'text',
      items: [
        { id: 'hs_ta_love', label: '偏爱有加', weight: 1.8 },
        { id: 'hs_ta_focus', label: '重点关注', weight: 3.2 },
        { id: 'hs_ta_normal', label: '寻常态度', weight: 3.5 },
        { id: 'hs_ta_avoid', label: '刻意回避', weight: 1.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_ta_mg',
          sourceWheelId: 'hs_middle_grade',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ta_mg_hi',
              name: '优等生(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_ta_love: 2.0,
                hs_ta_focus: 1.6,
                hs_ta_avoid: 0.4,
              },
            },
            {
              id: 'hs_ta_mg_lo',
              name: '薄弱生(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_ta_love: 0.4,
                hs_ta_avoid: 1.9,
              },
            },
          ],
        },
        {
          id: 'hs_ta_eq',
          sourceWheelId: 'hs_eq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ta_eq_hi',
              name: '高情商(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ta_love: 1.8, hs_ta_avoid: 0.4 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_study_first',
      name: '自习课最先学什么',
      zone: '七、日常学习与奖惩',
      description: '受 @行为习惯1 影响（卷王偏主科，空想/摆烂易走神）',
      mode: 'text',
      items: [
        { id: 'hs_sf_math', label: '数学', weight: 1 },
        { id: 'hs_sf_cn', label: '语文', weight: 1 },
        { id: 'hs_sf_en', label: '英语', weight: 1 },
        { id: 'hs_sf_minor', label: '三门副科', weight: 1 },
        { id: 'hs_sf_dream', label: '畅想未来', weight: 1 },
        { id: 'hs_sf_phil', label: '思考哲学', weight: 1 },
      ],
      sourceColumnRules: [
        {
          id: 'hs_sf_hab',
          sourceWheelId: 'hs_habit_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_sf_hab_hard',
              name: '卷王/劳模',
              values: ['卷王', '劳模'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sf_math: 1.6,
                hs_sf_cn: 1.4,
                hs_sf_en: 1.4,
                hs_sf_dream: 0.3,
                hs_sf_phil: 0.3,
              },
            },
            {
              id: 'hs_sf_hab_dream',
              name: '空想派/摸鱼/爱摆烂',
              values: ['空想派', '摸鱼', '爱摆烂'],
              defaultMultiplier: 1,
              itemMultipliers: {
                hs_sf_dream: 2.2,
                hs_sf_phil: 2.0,
              },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_math_qty',
      name: '一节课做数学题数',
      zone: '七、日常学习与奖惩',
      description: '受 @智商 与 @行为习惯1 影响，背后附数值参与后续参考',
      mode: 'text',
      items: [
        { id: 'hs_mq_0', label: '0', value: 0, weight: 1 },
        { id: 'hs_mq_1', label: '1', value: 1, weight: 1 },
        { id: 'hs_mq_23', label: '2-3', value: 2.5, weight: 1 },
        { id: 'hs_mq_45', label: '4-5', value: 4.5, weight: 1 },
        { id: 'hs_mq_610', label: '6-10', value: 8, weight: 1 },
        { id: 'hs_mq_10p', label: '10道以上', value: 12, weight: 1 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_mq_iq',
          sourceWheelId: 'hs_iq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mq_iq_hi',
              name: '高智商(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              numericRanges: [
                { id: 'hs_mq_r1', min: 6, max: 15, multiplier: 2.4 },
                { id: 'hs_mq_r2', min: 0, max: 1, multiplier: 0.35 },
              ],
            },
          ],
        },
        {
          id: 'hs_mq_hab',
          sourceWheelId: 'hs_habit_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mq_hab_hard',
              name: '卷王/劳模/急性子',
              values: ['卷王', '劳模', '急性子'],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'hs_mq_r3', min: 5, max: 15, multiplier: 1.9 }],
            },
            {
              id: 'hs_mq_hab_sloth',
              name: '爱摆烂/摸鱼/慢半拍',
              values: ['爱摆烂', '摸鱼', '慢半拍'],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'hs_mq_r4', min: 0, max: 3, multiplier: 2.0 }],
            },
          ],
        },
      ],
    },
    {
      id: 'hs_math_acc',
      name: '做题正确率',
      zone: '七、日常学习与奖惩',
      description: '受 @智商 与 @选科前数学 影响，直接联动选科后数学成绩',
      mode: 'text',
      items: [
        { id: 'hs_ma_0', label: '0%', value: 0, weight: 1 },
        { id: 'hs_ma_20', label: '20%', value: 20, weight: 1 },
        { id: 'hs_ma_50', label: '50%', value: 50, weight: 1 },
        { id: 'hs_ma_80', label: '80%', value: 80, weight: 1 },
        { id: 'hs_ma_100', label: '100%', value: 100, weight: 1 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_ma_iq',
          sourceWheelId: 'hs_iq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ma_iq_hi',
              name: '高智商(SSS/S)',
              values: [7, 6],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ma_100: 2.4, hs_ma_80: 2.0, hs_ma_0: 0.25 },
            },
            {
              id: 'hs_ma_iq_lo',
              name: '低智商(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ma_0: 2.0, hs_ma_20: 1.8, hs_ma_100: 0.3 },
            },
          ],
        },
        {
          id: 'hs_ma_pm',
          sourceWheelId: 'hs_pre_math',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ma_pm_hi',
              name: '数学高分(110+)',
              values: [115, 125, 135, 145],
              defaultMultiplier: 1,
              itemMultipliers: { hs_ma_100: 2.2, hs_ma_80: 1.8, hs_ma_0: 0.2 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_merit_yn',
      name: '是否获得三好学生',
      zone: '七、日常学习与奖惩',
      description: '受 @初中成绩水平 与 @老师对你的态度 影响；抽中「是」跳入次数盘',
      mode: 'text',
      items: [
        {
          id: 'hs_mry_y',
          label: '是',
          value: '是',
          weight: 3.5,
          jumpToWheelId: 'hs_merit_count',
        },
        { id: 'hs_mry_n', label: '否', value: '否', weight: 6.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_mr_mg',
          sourceWheelId: 'hs_middle_grade',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mr_mg_hi',
              name: '成绩优异(SSS/S/A)',
              values: [7, 6, 5],
              defaultMultiplier: 1,
              itemMultipliers: { hs_mry_y: 2.2, hs_mry_n: 0.65 },
            },
            {
              id: 'hs_mr_mg_lo',
              name: '成绩待提升(D/E)',
              values: [2, 1],
              defaultMultiplier: 1,
              itemMultipliers: { hs_mry_y: 0.35, hs_mry_n: 1.5 },
            },
          ],
        },
        {
          id: 'hs_mr_ta',
          sourceWheelId: 'hs_teacher_att',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_mr_ta_love',
              name: '师长青睐',
              values: ['偏爱有加', '重点关注'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_mry_y: 1.6 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_merit_count',
      name: '三好学生次数',
      zone: '七、日常学习与奖惩',
      description: '支线：递减分布（1 次最常见，3 次稀有）',
      mode: 'numeric',
      isBranchOnly: true,
      numeric: { start: 1, end: 3, step: 1, unit: '次' },
      distribution: { type: 'decay', steepness: 0.7, direction: 'desc' },
    },
    {
      id: 'hs_punish_yn',
      name: '是否受到处分',
      zone: '七、日常学习与奖惩',
      description: '受 @学校管理模式、@行为习惯1 与 @是否谈过恋爱 影响；抽中「是」跳入处分分支',
      mode: 'text',
      items: [
        {
          id: 'hs_pny_y',
          label: '是',
          value: '是',
          weight: 3.5,
          jumpToWheelId: 'hs_punish_count',
        },
        { id: 'hs_pny_n', label: '否', value: '否', weight: 6.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_pn_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_pn_m_strict',
              name: '高压严管学校',
              values: ['衡水模式', '纪律严苛'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_pny_y: 1.6 },
            },
          ],
        },
        {
          id: 'hs_pn_hab',
          sourceWheelId: 'hs_habit_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_pn_h_rebel',
              name: '杠精/急性子/爱摆烂',
              values: ['杠精', '急性子', '爱摆烂'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_pny_y: 1.7, hs_pny_n: 0.75 },
            },
            {
              id: 'hs_pn_h_good',
              name: '老好人/劳模/完美主义',
              values: ['老好人', '劳模', '完美主义'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_pny_y: 0.45, hs_pny_n: 1.4 },
            },
          ],
        },
        {
          id: 'hs_pn_love',
          sourceWheelId: 'hs_love_yn',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_pn_l_yes',
              name: '有恋爱经历',
              values: ['是'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_pny_y: 1.5 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_punish_count',
      name: '受到处分次数',
      zone: '七、日常学习与奖惩',
      description: '支线：递减分布，抽完跳入处分原因盘',
      mode: 'numeric',
      isBranchOnly: true,
      defaultNextWheelId: 'hs_punish_reason',
      numeric: { start: 1, end: 3, step: 1, unit: '次' },
      distribution: { type: 'decay', steepness: 1.0, direction: 'desc' },
    },
    {
      id: 'hs_punish_reason',
      name: '处分原因',
      zone: '七、日常学习与奖惩',
      description: '支线：走读生自动隐藏「没叠被子」；未恋爱自动隐藏「早恋」',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 'hs_pr_0', label: '打架斗殴', weight: 1 },
        { id: 'hs_pr_1', label: '逃学', weight: 1 },
        { id: 'hs_pr_2', label: '玩手机', weight: 1 },
        { id: 'hs_pr_3', label: '往垃圾桶里扔垃圾', weight: 1 },
        { id: 'hs_pr_4', label: '上学迟到', weight: 1 },
        {
          id: 'hs_pr_5',
          label: '没叠被子',
          weightExpr: '@是否住校 == "否" ? 0 : 1',
        },
        { id: 'hs_pr_6', label: '自习课睡觉', weight: 1 },
        { id: 'hs_pr_7', label: '上课说话', weight: 1 },
        {
          id: 'hs_pr_8',
          label: '早恋',
          weightExpr:
            '@是否谈过恋爱 == "否" ? 0 : (@是否谈过恋爱 == "是" ? 2.5 : 1)',
        },
        { id: 'hs_pr_9', label: '跑太快撞到教导主任', weight: 1 },
        { id: 'hs_pr_10', label: '偷偷点外卖', weight: 1 },
        { id: 'hs_pr_11', label: '没穿校服', weight: 1 },
        { id: 'hs_pr_12', label: '考试带小抄', weight: 1 },
        { id: 'hs_pr_13', label: '卸掉厕所门板', weight: 1 },
        { id: 'hs_pr_14', label: '忘记当天值日', weight: 1 },
      ],
    },

    // =========================================================================
    // 八、选科冲刺与高考录取（18 盘）
    // =========================================================================
    {
      id: 'hs_post_math',
      name: '选科后数学',
      zone: '八、选科冲刺与高考录取',
      description: '150 分制：围绕 @选科前数学+5 呈钟形分布，叠加重点班与正确率加成',
      mode: 'text',
      items: make150ScoreItems(
        'hs_pom',
        '@选科前数学 > 0 ? clamp(@选科前数学 + 5, 25, 145) : 95',
        26
      ),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_pom_kc',
          sourceWheelId: 'hs_key_class',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_pom_kc_y',
              name: '重点班',
              values: ['是'],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'hs_pom_r1', min: 115, max: 150, multiplier: 1.5 }],
            },
          ],
        },
        {
          id: 'hs_pom_acc',
          sourceWheelId: 'hs_math_acc',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_pom_acc_hi',
              name: '高正确率(80%/100%)',
              values: [80, 100],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'hs_pom_r2', min: 115, max: 150, multiplier: 1.6 }],
            },
          ],
        },
      ],
    },
    {
      id: 'hs_post_chinese',
      name: '选科后语文',
      zone: '八、选科冲刺与高考录取',
      description: '150 分制：围绕 @选科前语文+4 呈钟形波动',
      mode: 'text',
      items: make150ScoreItems(
        'hs_poc',
        '@选科前语文 > 0 ? clamp(@选科前语文 + 4, 30, 142) : 100',
        22
      ),
    },
    {
      id: 'hs_post_english',
      name: '选科后英语',
      zone: '八、选科冲刺与高考录取',
      description: '150 分制：围绕 @选科前英语+5 呈钟形波动',
      mode: 'text',
      items: make150ScoreItems(
        'hs_poe',
        '@选科前英语 > 0 ? clamp(@选科前英语 + 5, 25, 145) : 98',
        24
      ),
    },
    {
      id: 'hs_post_first_elec',
      name: '首选科目原始分',
      zone: '八、选科冲刺与高考录取',
      description: '100 分制：自动读取 @选科方向 对应的物理或历史选科前成绩',
      mode: 'text',
      items: make100ScoreItems(
        'hs_pof',
        '@选科方向 == "历史方向" ? (@选科前历史 > 0 ? @选科前历史 : 68) : (@选科前物理 > 0 ? @选科前物理 : 65)',
        20
      ),
    },
    {
      id: 'hs_post_second_elec',
      name: '再选科目1原始分',
      zone: '八、选科冲刺与高考录取',
      description: '100 分制：自动按 @选科组合 继承化/生/政选科前原始分',
      mode: 'text',
      items: make100ScoreItems(
        'hs_pos',
        'contains(@选科组合, "化") && @选科前化学 > 0 ? @选科前化学 : (contains(@选科组合, "生") && @选科前生物 > 0 ? @选科前生物 : (contains(@选科组合, "政") && @选科前政治 > 0 ? @选科前政治 : 68))',
        20
      ),
    },
    {
      id: 'hs_post_third_elec',
      name: '再选科目2原始分',
      zone: '八、选科冲刺与高考录取',
      description: '100 分制：自动按 @选科组合 继承地/政/生选科前原始分',
      mode: 'text',
      items: make100ScoreItems(
        'hs_pot',
        'contains(@选科组合, "地") && @选科前地理 > 0 ? @选科前地理 : (contains(@选科组合, "政") && @选科前政治 > 0 ? @选科前政治 : (contains(@选科组合, "生") && @选科前生物 > 0 ? @选科前生物 : 68))',
        20
      ),
    },
    {
      id: 'hs_regret_combo',
      name: '是否后悔选科',
      zone: '八、选科冲刺与高考录取',
      description: '抽中「是」跳入是否更改选科支线',
      mode: 'text',
      items: [
        {
          id: 'hs_reg_y',
          label: '是',
          value: '是',
          weight: 5,
          jumpToWheelId: 'hs_change_combo',
        },
        { id: 'hs_reg_n', label: '否', value: '否', weight: 5 },
      ],
    },
    {
      id: 'hs_change_combo',
      name: '是否更改选科',
      zone: '八、选科冲刺与高考录取',
      description: '支线：后悔后是否真正转科',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 'hs_chc_y', label: '是', value: '是', weight: 2.5 },
        { id: 'hs_chc_n', label: '否', value: '否', weight: 7.5 },
      ],
    },
    {
      id: 'hs_g2_best',
      name: '高二最高分数',
      zone: '八、选科冲刺与高考录取',
      description: '300~700 数字正态盘：汇总 6 科成绩并叠加 @学籍 教育资源、学校水平、重点班与智商偏移',
      mode: 'numeric',
      numeric: {
        start: 300,
        end: 700,
        step: 20,
        unit: '分',
        valueLabels: EXAM_VALUE_LABELS,
      },
      distribution: {
        type: 'normal',
        centerExpr:
          '@选科后数学 > 0 && @选科后语文 > 0 && @选科后英语 > 0 && @首选科目原始分 > 0 && @再选科目1原始分 > 0 && @再选科目2原始分 > 0 ? clamp(@选科后数学 + @选科后语文 + @选科后英语 + @首选科目原始分 + @再选科目1原始分 + @再选科目2原始分, 330, 675) : 510',
        spread: 60,
      },
      sourceColumnRules: [
        {
          id: 'hs_g2_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_g2_o_high',
              name: '高分卷王/教育强区(+18)',
              values: ['河北', '山东', '浙江', '江苏', '湖北', '湖南', '河南', '北京', '上海'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 18 },
            },
            {
              id: 'hs_g2_o_west',
              name: '西部教育偏弱区(-20)',
              values: ['西藏', '青海', '新疆', '宁夏', '甘肃', '贵州', '云南', '广西', '海南'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -20 },
            },
          ],
        },
        {
          id: 'hs_g2_st',
          sourceWheelId: 'hs_school_tier',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_g2_st5',
              name: '省级重点(+30)',
              values: [5],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 30 },
            },
            {
              id: 'hs_g2_st4',
              name: '市级重点(+15)',
              values: [4],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 15 },
            },
            {
              id: 'hs_g2_st2',
              name: '一般水平(-15)',
              values: [2],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -15 },
            },
            {
              id: 'hs_g2_st1',
              name: '差点没考上(-35)',
              values: [1],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -35 },
            },
          ],
        },
        {
          id: 'hs_g2_kc',
          sourceWheelId: 'hs_key_class',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_g2_kc_y',
              name: '重点班(+15)',
              values: ['是'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 15 },
            },
          ],
        },
        {
          id: 'hs_g2_iq',
          sourceWheelId: 'hs_iq',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_g2_iq_hi',
              name: '高智商(+15)',
              values: [7, 6],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 15 },
            },
            {
              id: 'hs_g2_iq_lo',
              name: '待提升(-15)',
              values: [2, 1],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -15 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_g3_mock1',
      name: '高三一模分数',
      zone: '八、选科冲刺与高考录取',
      description: '以 @高二最高分数+8 为基准，叠加学校管理模式与老师态度影响',
      mode: 'numeric',
      numeric: {
        start: 300,
        end: 700,
        step: 20,
        unit: '分',
        valueLabels: EXAM_VALUE_LABELS,
      },
      distribution: {
        type: 'normal',
        centerExpr: '@高二最高分数 > 0 ? clamp(@高二最高分数 + 8, 320, 685) : 515',
        spread: 48,
      },
      sourceColumnRules: [
        {
          id: 'hs_m1_mode',
          sourceWheelId: 'hs_school_mode',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_m1_m_hs',
              name: '衡水模式(+15)',
              values: ['衡水模式'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 15 },
            },
            {
              id: 'hs_m1_m_free',
              name: '自由轻松(-10)',
              values: ['自由轻松'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -10 },
            },
          ],
        },
        {
          id: 'hs_m1_ta',
          sourceWheelId: 'hs_teacher_att',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_m1_ta_love',
              name: '师长偏爱(+10)',
              values: ['偏爱有加'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 10 },
            },
            {
              id: 'hs_m1_ta_avoid',
              name: '刻意回避(-12)',
              values: ['刻意回避'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -12 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_g3_mock2',
      name: '高三二模分数',
      zone: '八、选科冲刺与高考录取',
      description: '以 @高三一模分数+10 为基准，受 @行为习惯1 冲刺状态调节',
      mode: 'numeric',
      numeric: {
        start: 300,
        end: 700,
        step: 20,
        unit: '分',
        valueLabels: EXAM_VALUE_LABELS,
      },
      distribution: {
        type: 'normal',
        centerExpr: '@高三一模分数 > 0 ? clamp(@高三一模分数 + 10, 320, 690) : 525',
        spread: 44,
      },
      sourceColumnRules: [
        {
          id: 'hs_m2_hab',
          sourceWheelId: 'hs_habit_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_m2_h_up',
              name: '卷王/劳模(+15)',
              values: ['卷王', '劳模'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 15 },
            },
            {
              id: 'hs_m2_h_down',
              name: '爱摆烂/摸鱼(-15)',
              values: ['爱摆烂', '摸鱼'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -15 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_g3_mock3',
      name: '高三三模分数',
      zone: '八、选科冲刺与高考录取',
      description: '考前最后一次模拟：围绕 @高三二模分数+8 收敛波动',
      mode: 'numeric',
      numeric: {
        start: 300,
        end: 700,
        step: 20,
        unit: '分',
        valueLabels: EXAM_VALUE_LABELS,
      },
      distribution: {
        type: 'normal',
        centerExpr: '@高三二模分数 > 0 ? clamp(@高三二模分数 + 8, 320, 692) : 535',
        spread: 40,
      },
    },
    {
      id: 'hs_gaokao',
      name: '高考分数',
      zone: '八、选科冲刺与高考录取',
      description: '终极一战！继承三模基准并受 @学籍 高考竞争格局、@身体素质 与 @情绪特点1 影响',
      mode: 'numeric',
      numeric: {
        start: 300,
        end: 700,
        step: 20,
        unit: '分',
        valueLabels: EXAM_VALUE_LABELS,
      },
      distribution: {
        type: 'normal',
        centerExpr:
          '@高三三模分数 > 0 ? clamp(@高三三模分数 + 5, 320, 695) : (@高二最高分数 > 0 ? clamp(@高二最高分数 + 18, 320, 690) : 535)',
        spread: 38,
      },
      sourceColumnRules: [
        {
          id: 'hs_gk_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_gk_o_high',
              name: '高分卷王/教育强区(+20)',
              values: ['河北', '山东', '浙江', '江苏', '湖北', '湖南', '河南', '北京', '上海'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 20 },
            },
            {
              id: 'hs_gk_o_west',
              name: '西部教育偏弱区(-20)',
              values: ['西藏', '青海', '新疆', '宁夏', '甘肃', '贵州', '云南', '广西', '海南'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -20 },
            },
          ],
        },
        {
          id: 'hs_gk_phy',
          sourceWheelId: 'hs_physique',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_gk_phy_hi',
              name: '铁人/强壮(+10)',
              values: [7, 6],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 10 },
            },
            {
              id: 'hs_gk_phy_lo',
              name: '医院常客/病痛(-18)',
              values: [2, 1],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -18 },
            },
          ],
        },
        {
          id: 'hs_gk_mood',
          sourceWheelId: 'hs_mood_1',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_gk_m_calm',
              name: '松弛/乐观(+10)',
              values: ['松弛', '乐观'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 10 },
            },
            {
              id: 'hs_gk_m_tense',
              name: '紧绷/敏感/抑郁(-12)',
              values: ['紧绷', '敏感', '抑郁'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: -12 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_admit_univ',
      name: '录取院校',
      zone: '八、选科冲刺与高考录取',
      description:
        '600分以上按 @高考分数 精准分层匹配 39 所 985/国科大/港三与顶尖 211（高一档保留约 1% 捡漏机会），600分以下切换为对应本科/专科层次，并兼顾 @选科方向 与 @学籍 招生倾斜',
      mode: 'text',
      items: UNIVERSITY_CATALOG.map((u) => ({
        id: u.id,
        label: u.label,
        value: u.label,
        weight: 1,
      })),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_au_gk',
          sourceWheelId: 'hs_gaokao',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_au_gk_700',
              name: '700以上：清北绝对主导，复交急剧压缩',
              values: [700],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_thu: 43,
                hs_au_pku: 41,
                hs_au_fdu: 4.0,
                hs_au_sjtu: 4.0,
                hs_au_zju: 1.6,
                hs_au_ustc: 1.5,
                hs_au_ucas: 1.5,
                hs_au_hk3: 1.6,
                hs_au_nju: 0.9,
                hs_au_ruc: 0.9,
              },
            },
            {
              id: 'hs_au_gk_680',
              name: '680分：清北强势竞争 + 复交华五巅峰主场',
              values: [680],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_thu: 14,
                hs_au_pku: 14,
                hs_au_fdu: 13,
                hs_au_sjtu: 13,
                hs_au_zju: 8.5,
                hs_au_nju: 6.5,
                hs_au_ustc: 6.5,
                hs_au_ruc: 6.5,
                hs_au_ucas: 5.5,
                hs_au_hk3: 5.5,
                hs_au_buaa: 0.5,
                hs_au_tongji: 0.5,
                hs_au_bit: 0.5,
                hs_au_nku: 0.5,
                hs_au_tju: 0.5,
                hs_au_whu: 0.5,
                hs_au_hust: 0.5,
                hs_au_xjtu: 0.5,
                hs_au_hit: 0.5,
                hs_au_seu: 0.5,
                hs_au_sysu: 0.5,
                hs_au_bnu: 0.5,
                hs_au_uestc: 0.5,
                hs_au_xmu: 0.5,
              },
            },
            {
              id: 'hs_au_gk_660',
              name: '660分：复交华五与上位985双主角 + 清北1%捡漏',
              values: [660],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_thu: 0.5,
                hs_au_pku: 0.5,
                hs_au_fdu: 8.5,
                hs_au_sjtu: 8.5,
                hs_au_zju: 6.5,
                hs_au_nju: 5.5,
                hs_au_ustc: 5.0,
                hs_au_ruc: 5.5,
                hs_au_ucas: 4.0,
                hs_au_hk3: 4.5,
                hs_au_buaa: 4.2,
                hs_au_tongji: 4.2,
                hs_au_bit: 3.8,
                hs_au_nku: 3.6,
                hs_au_whu: 3.8,
                hs_au_hust: 3.6,
                hs_au_xjtu: 3.6,
                hs_au_hit: 3.8,
                hs_au_seu: 3.5,
                hs_au_sysu: 3.4,
                hs_au_tju: 3.0,
                hs_au_bnu: 3.0,
                hs_au_uestc: 3.0,
                hs_au_xmu: 2.5,
                hs_au_scut: 0.5,
                hs_au_nwpu: 0.5,
                hs_au_scu: 0.5,
                hs_au_nudt: 0.5,
              },
            },
            {
              id: 'hs_au_gk_640',
              name: '640分：上位与中坚985主力 + 复交华五1.5%捡漏',
              values: [640],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_fdu: 0.2,
                hs_au_sjtu: 0.2,
                hs_au_zju: 0.2,
                hs_au_nju: 0.2,
                hs_au_ustc: 0.2,
                hs_au_ruc: 0.2,
                hs_au_ucas: 0.15,
                hs_au_hk3: 0.15,
                hs_au_buaa: 3.8,
                hs_au_tongji: 3.8,
                hs_au_bit: 3.8,
                hs_au_nku: 3.6,
                hs_au_whu: 3.8,
                hs_au_hust: 3.8,
                hs_au_xjtu: 3.8,
                hs_au_hit: 3.6,
                hs_au_seu: 3.6,
                hs_au_sysu: 3.6,
                hs_au_tju: 3.4,
                hs_au_bnu: 3.2,
                hs_au_uestc: 3.2,
                hs_au_xmu: 3.0,
                hs_au_scut: 4.5,
                hs_au_nwpu: 4.5,
                hs_au_scu: 4.2,
                hs_au_sdu: 4.0,
                hs_au_csu: 4.0,
                hs_au_hnu: 3.8,
                hs_au_ecnu: 4.2,
                hs_au_dlut: 3.8,
                hs_au_cau: 3.8,
                hs_au_cqu: 3.6,
                hs_au_nudt: 3.8,
                hs_au_jlu: 3.3,
                hs_au_top211: 1.0,
              },
            },
            {
              id: 'hs_au_gk_620',
              name: '620分：中坚/性价比985与顶尖211主力 + 上位985约1.4%捡漏',
              values: [620],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_buaa: 0.1,
                hs_au_tongji: 0.1,
                hs_au_bit: 0.1,
                hs_au_nku: 0.1,
                hs_au_tju: 0.1,
                hs_au_whu: 0.1,
                hs_au_hust: 0.1,
                hs_au_xjtu: 0.1,
                hs_au_hit: 0.1,
                hs_au_seu: 0.1,
                hs_au_sysu: 0.1,
                hs_au_bnu: 0.1,
                hs_au_uestc: 0.1,
                hs_au_xmu: 0.1,
                hs_au_scut: 4.6,
                hs_au_nwpu: 4.6,
                hs_au_scu: 4.8,
                hs_au_sdu: 4.8,
                hs_au_csu: 4.8,
                hs_au_hnu: 4.6,
                hs_au_ecnu: 4.2,
                hs_au_dlut: 4.6,
                hs_au_cau: 4.4,
                hs_au_cqu: 4.4,
                hs_au_nudt: 3.4,
                hs_au_jlu: 4.4,
                hs_au_neu: 6.5,
                hs_au_lzu: 6.5,
                hs_au_ouc: 6.0,
                hs_au_muc: 6.0,
                hs_au_nwafu: 5.5,
                hs_au_top211: 9.5,
                hs_au_good211: 5.0,
              },
            },
            {
              id: 'hs_au_gk_600',
              name: '600分：末流985与211主力 + 中坚985约1.2%捡漏',
              values: [600],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_scut: 0.1,
                hs_au_nwpu: 0.1,
                hs_au_scu: 0.1,
                hs_au_sdu: 0.1,
                hs_au_csu: 0.1,
                hs_au_hnu: 0.1,
                hs_au_ecnu: 0.1,
                hs_au_dlut: 0.1,
                hs_au_cau: 0.1,
                hs_au_cqu: 0.1,
                hs_au_nudt: 0.1,
                hs_au_jlu: 0.1,
                hs_au_neu: 7.0,
                hs_au_lzu: 8.0,
                hs_au_ouc: 7.0,
                hs_au_muc: 7.0,
                hs_au_nwafu: 8.8,
                hs_au_top211: 18.0,
                hs_au_good211: 33.0,
                hs_au_tier1: 10.0,
              },
            },
            {
              id: 'hs_au_gk_580',
              name: '580分：强一本/双一流为主 + 末流985约1.1%捡漏',
              values: [580],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_neu: 0.2,
                hs_au_lzu: 0.25,
                hs_au_ouc: 0.2,
                hs_au_muc: 0.2,
                hs_au_nwafu: 0.25,
                hs_au_top211: 3.9,
                hs_au_good211: 20.0,
                hs_au_tier1: 55.0,
                hs_au_pub: 20.0,
              },
            },
            {
              id: 'hs_au_gk_540',
              name: '540-560分：一本与普通公办本科',
              values: [540, 560],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_good211: 4,
                hs_au_tier1: 46,
                hs_au_pub: 46,
                hs_au_priv: 4,
              },
            },
            {
              id: 'hs_au_gk_480',
              name: '480-520分：普通公办与民办本科',
              values: [480, 500, 520],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_tier1: 6,
                hs_au_pub: 68,
                hs_au_priv: 23,
                hs_au_voc: 3,
              },
            },
            {
              id: 'hs_au_gk_420',
              name: '420-460分：民办本科/本科压线与高职专科',
              values: [420, 440, 460],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_pub: 22,
                hs_au_priv: 55,
                hs_au_voc: 23,
              },
            },
            {
              id: 'hs_au_gk_lo',
              name: '400分及以下：高职专科为主',
              values: [300, 320, 340, 360, 380, 400],
              defaultMultiplier: 0,
              itemMultipliers: {
                hs_au_priv: 15,
                hs_au_voc: 85,
              },
            },
          ],
        },
        {
          id: 'hs_au_track',
          sourceWheelId: 'hs_track',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_au_tr_hist',
              name: '历史方向偏好(人文社科强校加权，纯理工大幅降低)',
              values: ['历史方向'],
              defaultMultiplier: 1,
              itemMultipliers: Object.fromEntries(
                UNIVERSITY_CATALOG.filter((u) => u.stemBias).map((u) => [
                  u.id,
                  u.id === 'hs_au_thu' ? 0.7 : u.stemBias === 'stem' ? 0.15 : 1.45,
                ])
              ),
            },
            {
              id: 'hs_au_tr_phy',
              name: '物理方向偏好(理工强校略微加权)',
              values: ['物理方向'],
              defaultMultiplier: 1,
              itemMultipliers: Object.fromEntries(
                UNIVERSITY_CATALOG.filter((u) => u.stemBias).map((u) => [
                  u.id,
                  u.stemBias === 'stem' ? 1.15 : 0.95,
                ])
              ),
            },
          ],
        },
        {
          id: 'hs_au_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: buildUniversityOriginColumns(),
        },
      ],
    },
    {
      id: 'hs_admit_prov',
      name: '录取院校所在省份',
      zone: '八、选科冲刺与高考录取',
      description:
        '联动 @录取院校（具名高校自动锁定真实所在省区）与 @高考分数（660+自动屏蔽无985省区，700+高度集中京沪华五），常规分数段叠加 @学籍 本省倾向',
      mode: 'text',
      items: PROVINCES.map((name, idx) => {
        const base = HIGHER_ED_HUBS.has(name) ? 1.4 : 1.0;
        return {
          id: `hs_ap_${idx}`,
          label: name,
          value: name,
          weightExpr: `@学籍 == "${name}" ? 2.8 : ${base}`,
        };
      }),
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_ap_univ',
          sourceWheelId: 'hs_admit_univ',
          scope: 'wheel',
          columns: [
            ...buildProvLockColumnsFromCatalog(),
            {
              id: 'hs_ap_u_top211',
              name: '顶尖行业211集中省市',
              values: ['顶尖行业211(两财一贸/两电一邮/法大等)'],
              defaultMultiplier: 0,
              itemMultipliers: {
                [provItemId('北京')]: 4.0,
                [provItemId('上海')]: 3.5,
                [provItemId('江苏')]: 2.2,
                [provItemId('陕西')]: 2.0,
                [provItemId('四川')]: 1.8,
                [provItemId('湖北')]: 1.8,
                [provItemId('广东')]: 1.8,
                [provItemId('天津')]: 1.4,
                [provItemId('浙江')]: 1.2,
              },
            },
          ],
        },
        {
          id: 'hs_ap_gk',
          sourceWheelId: 'hs_gaokao',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_ap_gk_700',
              name: '700以上：京沪绝对集中，屏蔽无985省',
              values: [700],
              defaultMultiplier: 0,
              itemMultipliers: makeScoreProvMultipliers(
                {
                  北京: 50,
                  上海: 8,
                  香港: 3,
                  浙江: 2.5,
                  江苏: 2.0,
                  安徽: 2.0,
                },
                0.01
              ),
            },
            {
              id: 'hs_ap_gk_680',
              name: '680分：京沪华五与上位985重镇，屏蔽无985省',
              values: [680],
              defaultMultiplier: 0,
              itemMultipliers: makeScoreProvMultipliers(
                {
                  北京: 24,
                  上海: 18,
                  浙江: 7,
                  江苏: 6,
                  安徽: 6,
                  香港: 6,
                  湖北: 1.4,
                  广东: 1.4,
                  陕西: 1.4,
                  天津: 1.4,
                  四川: 1.4,
                  黑龙江: 1.4,
                  湖南: 1.4,
                  福建: 1.4,
                },
                0.05
              ),
            },
            {
              id: 'hs_ap_gk_660',
              name: '660分：沪京江浙与强985省集中，屏蔽无985省',
              values: [660],
              defaultMultiplier: 0,
              itemMultipliers: makeScoreProvMultipliers(
                {
                  上海: 15,
                  北京: 14,
                  浙江: 9,
                  江苏: 8,
                  安徽: 7,
                  香港: 6,
                  湖北: 5.5,
                  广东: 5.5,
                  陕西: 5.5,
                  天津: 5.5,
                  四川: 5.5,
                  黑龙江: 5.5,
                  福建: 5.5,
                  湖南: 5.5,
                },
                0.8
              ),
            },
            {
              id: 'hs_ap_gk_640',
              name: '640分：985覆盖省为主导',
              values: [640],
              defaultMultiplier: 0.05,
              itemMultipliers: makeScoreProvMultipliers(
                {
                  北京: 9,
                  上海: 8,
                  江苏: 7,
                  湖北: 7,
                  陕西: 7,
                  广东: 7,
                  四川: 7,
                  天津: 6.5,
                  湖南: 6.5,
                  黑龙江: 6,
                  福建: 5.5,
                  浙江: 5,
                  安徽: 4.5,
                  香港: 3,
                },
                4.0
              ),
            },
            {
              id: 'hs_ap_gk_620',
              name: '620分：中坚985与强211省区',
              values: [620],
              defaultMultiplier: 0.2,
              itemMultipliers: makeScoreProvMultipliers(
                {
                  北京: 4.8,
                  上海: 4.8,
                  江苏: 4.8,
                  湖北: 4.8,
                  陕西: 4.8,
                  四川: 4.8,
                  广东: 4.8,
                  湖南: 4.8,
                  山东: 4.8,
                  辽宁: 4.8,
                  香港: 2.5,
                },
                4.2
              ),
            },
            {
              id: 'hs_ap_gk_600',
              name: '600分：985与211高校省区倾斜',
              values: [600],
              defaultMultiplier: 0.45,
              itemMultipliers: makeScoreProvMultipliers(
                {
                  北京: 2.8,
                  上海: 2.8,
                  江苏: 2.8,
                  湖北: 2.8,
                  陕西: 2.8,
                  四川: 2.8,
                  广东: 2.8,
                  辽宁: 2.8,
                  甘肃: 2.8,
                  山东: 2.8,
                  湖南: 2.8,
                  香港: 1.5,
                },
                2.4
              ),
            },
          ],
        },
      ],
    },
    {
      id: 'hs_admit_major',
      name: '录取到的专业类别',
      zone: '八、选科冲刺与高考录取',
      description: '自动随 @选科方向 切换 17 个文科或 42 个理工农医专业类',
      mode: 'text',
      items: [
        ...ART_MAJORS.map((name, idx) => ({
          id: `hs_maj_art_${idx}`,
          label: name,
          value: name,
          weightExpr: '@选科方向 == "历史方向" ? 1 : 0',
        })),
        ...SCIENCE_MAJORS.map((m, idx) => ({
          id: `hs_maj_sci_${idx}`,
          label: m.name,
          value: m.name,
          weightExpr: m.chemBoost
            ? '@选科方向 == "历史方向" ? 0 : (@选科组合 == "" ? 1 : (contains(@选科组合, "化") ? 1.4 : 0.45))'
            : '@选科方向 == "历史方向" ? 0 : 1',
        })),
      ],
    },
    {
      id: 'hs_retake_yn',
      name: '是否选择复读',
      zone: '八、选科冲刺与高考录取',
      description: '受 @学籍 复读文化与 @高考分数 影响：高分几乎不复读，复读大省复读率显著提高',
      mode: 'text',
      items: [
        {
          id: 'hs_rty_y',
          label: '是',
          value: '是',
          weight: 1.5,
          jumpToWheelId: 'hs_gaokao_retake',
        },
        { id: 'hs_rty_n', label: '否', value: '否', weight: 8.5 },
      ],
      columnRuleStackMode: 'multiplicative',
      sourceColumnRules: [
        {
          id: 'hs_rt_origin',
          sourceWheelId: 'hs_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_rt_o_high',
              name: '复读大省',
              values: ['河南', '安徽', '河北', '山东', '江西', '湖南', '山西', '广西', '贵州'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_rty_y: 1.9, hs_rty_n: 0.8 },
            },
            {
              id: 'hs_rt_o_low',
              name: '京沪津港澳台极少复读',
              values: ['北京', '上海', '天津', '香港', '澳门', '台湾'],
              defaultMultiplier: 1,
              itemMultipliers: { hs_rty_y: 0.35, hs_rty_n: 1.5 },
            },
          ],
        },
        {
          id: 'hs_rt_gk',
          sourceWheelId: 'hs_gaokao',
          scope: 'wheel',
          columns: [
            {
              id: 'hs_rt_gk_hi',
              name: '高分上岸(640+)',
              values: [640, 660, 680, 700],
              defaultMultiplier: 1,
              itemMultipliers: { hs_rty_y: 0.1, hs_rty_n: 2.0 },
            },
            {
              id: 'hs_rt_gk_mid',
              name: '中坚分段(540-620)',
              values: [540, 560, 580, 600, 620],
              defaultMultiplier: 1,
              itemMultipliers: { hs_rty_y: 0.9, hs_rty_n: 1.1 },
            },
            {
              id: 'hs_rt_gk_lo',
              name: '意难平/失常(300-520)',
              values: [300, 320, 340, 360, 380, 400, 420, 440, 460, 480, 500, 520],
              defaultMultiplier: 1,
              itemMultipliers: { hs_rty_y: 2.6, hs_rty_n: 0.7 },
            },
          ],
        },
      ],
    },
    {
      id: 'hs_gaokao_retake',
      name: '复读后的高考分数',
      zone: '八、选科冲刺与高考录取',
      description: '支线：以 @高考分数+35 为中心再战一年（祝金榜题名！）',
      mode: 'numeric',
      isBranchOnly: true,
      numeric: {
        start: 300,
        end: 700,
        step: 20,
        unit: '分',
        valueLabels: EXAM_VALUE_LABELS,
      },
      distribution: {
        type: 'normal',
        centerExpr: '@高考分数 > 0 ? clamp(@高考分数 + 35, 340, 700) : 560',
        spread: 42,
      },
    },
  ],
  globalTagRules: [],
};
