import type { SpinProject } from '../core/types';

const PROVINCES = [
  '澳门', '台湾', '北京', '天津', '上海', '重庆', '河北', '山西',
  '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽', '福建', '江西',
  '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '四川',
  '贵州', '云南', '陕西', '甘肃', '青海', '内蒙古', '宁夏', '新疆',
  '西藏', '香港',
];

/**
 * 内置示例套盘：「随机人生档案（联动版）」
 * 直接演示 ProjectSpin 的四大核心联动能力：
 * 1. 同一盘权重 <= 0 自动隐藏（成长所在地根据 @学籍 自动在普通省 / 直辖市 / 特别行政区间变身）
 * 2. 数字区间盘 + 正态曲线动态偏置（身高随 @性别 自动偏移中心；体重随 @身高 自动计算标准 BMI 中心）
 * 3. 多维度前置结果驱动选项概率（天赋词条根据 @身高、@成长所在地 动态变化权重）
 * 4. 跨区分支跳转（抽中稀有词条时，目录自动高亮推荐跳入「隐藏支线区」）
 */
export const LIFE_PROFILE_PRESET: SpinProject = {
  id: 'preset_life_profile_v1',
  name: '随机人生档案（联动版）',
  description: '演示前置结果联动、权重<=0自动隐藏、数字正态分布与隐藏支线跳转',
  schemaVersion: 1,
  presetRevision: 1,
  wheels: [
    {
      id: 'w_origin',
      name: '学籍',
      zone: '基础档案',
      description: '34个省级行政区，结果将直接改变下一盘「成长所在地」的选项',
      mode: 'text',
      items: PROVINCES.map((name, idx) => ({
        id: `prov_${idx}`,
        label: name,
        value: name,
        weight: 1,
      })),
    },
    {
      id: 'w_city_tier',
      name: '成长所在地',
      zone: '基础档案',
      description:
        '同一转盘自动变身：抽到直辖市或港澳台时，不适用项权重自动归 0 并隐藏',
      mode: 'text',
      items: [
        {
          id: 'tier_capital',
          label: '省会城市',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
          tags: ['城市'],
        },
        {
          id: 'tier_prefecture',
          label: '普通地级市',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
          tags: ['城市'],
        },
        {
          id: 'tier_county',
          label: '县城城区',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
          tags: ['县乡'],
        },
        {
          id: 'tier_rural',
          label: '乡镇农村',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆", "香港", "澳门") ? 0 : 1',
          tags: ['县乡'],
        },
        {
          id: 'tier_metro_core',
          label: '直辖市核心区',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆") ? 1.2 : 0',
          tags: ['直辖市', '城市'],
        },
        {
          id: 'tier_metro_suburb',
          label: '直辖市近郊',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆") ? 1 : 0',
          tags: ['直辖市'],
        },
        {
          id: 'tier_metro_outer',
          label: '直辖市远郊',
          weightExpr: 'in(@学籍, "北京", "上海", "天津", "重庆") ? 0.8 : 0',
          tags: ['直辖市'],
        },
        {
          id: 'tier_sar_urban',
          label: '繁华都会区',
          weightExpr: 'in(@学籍, "香港", "澳门") ? 1.5 : 0',
          tags: ['特区', '城市'],
        },
        {
          id: 'tier_sar_island',
          label: '离岛/静谧社区',
          weightExpr: 'in(@学籍, "香港", "澳门") ? 0.8 : 0',
          tags: ['特区'],
        },
      ],
    },
    {
      id: 'w_gender',
      name: '性别',
      zone: '基础档案',
      description: '决定后续「身高」正态分布曲线的中心位置',
      mode: 'text',
      items: [
        { id: 'g_male', label: '男', value: '男', weight: 1, color: '#2F80ED' },
        { id: 'g_female', label: '女', value: '女', weight: 1, color: '#F44BA8' },
      ],
    },
    {
      id: 'w_height',
      name: '身高',
      zone: '身体数值（数字联动）',
      description: '数字盘 + 正态钟形曲线：男生中心 175cm，女生中心 163cm',
      mode: 'numeric',
      numeric: {
        start: 150,
        end: 195,
        step: 5,
        unit: 'cm',
      },
      distribution: {
        type: 'normal',
        centerExpr: '@性别 == "女" ? 163 : 175',
        spread: 8,
      },
    },
    {
      id: 'w_weight',
      name: '体重',
      zone: '身体数值（数字联动）',
      description: '数字盘 + 正态曲线：中心自动联动 @身高（标准体重 ≈ 身高 - 105）',
      mode: 'numeric',
      numeric: {
        start: 40,
        end: 100,
        step: 5,
        unit: 'kg',
      },
      distribution: {
        type: 'normal',
        centerExpr: '@身高 > 0 ? (@身高 - 105) : 65',
        spread: 10,
      },
    },
    {
      id: 'w_luck',
      name: '幸运指数',
      zone: '数值曲线示例',
      description: '1~10 数字盘 + 指数衰减曲线（越高越稀有）',
      mode: 'numeric',
      numeric: {
        start: 1,
        end: 10,
        step: 1,
      },
      distribution: {
        type: 'decay',
        steepness: 2.2,
        direction: 'desc',
      },
    },
    {
      id: 'w_destiny',
      name: '人生开局词条',
      zone: '事件与分支',
      description: '权重受 @幸运指数、@身高 影响；抽中「天选奇遇」会触发跳转到隐藏支线区！',
      mode: 'text',
      items: [
        {
          id: 'd_normal',
          label: '平平无奇打工人',
          weightExpr: 'max(1, 10 - @幸运指数)',
        },
        {
          id: 'd_athlete',
          label: '体校特长生',
          weightExpr: '@身高 >= 180 ? 5 : (@身高 >= 170 ? 2 : 0.4)',
        },
        {
          id: 'd_scholar',
          label: '卷王学霸',
          weightExpr: 'contains(@成长所在地, "省会") || contains(@成长所在地, "直辖市") ? 4 : 2',
        },
        {
          id: 'd_mystery',
          label: '触发天选奇遇 →',
          weightExpr: 'max(1, @幸运指数 * 1.2)',
          jumpToWheelId: 'w_secret_branch',
          color: '#8B5CF6',
        },
      ],
    },
    {
      id: 'w_secret_branch',
      name: '隐藏支线：天选奇遇',
      zone: '隐藏支线区',
      description: '仅在抽中「触发天选奇遇」时自动推荐跳转至此分区！',
      mode: 'text',
      isBranchOnly: true,
      items: [
        { id: 's_1', label: '觉醒超强第六感', weight: 2, color: '#8B5CF6' },
        { id: 's_2', label: '继承神秘老宅', weight: 2, color: '#FF9F1C' },
        { id: 's_3', label: '偶遇贵人提拔', weight: 3, color: '#00C48C' },
        { id: 's_4', label: '一夜爆红成顶流', weightExpr: '@幸运指数 >= 6 ? 3 : 1', color: '#FF4D4F' },
      ],
    },
  ],
};
