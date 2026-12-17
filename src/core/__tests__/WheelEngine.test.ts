import { describe, expect, it } from 'vitest';
import { WheelEngine } from '../WheelEngine';
import { ExpressionEvaluator } from '../expression/ExpressionEvaluator';
import { LIFE_PROFILE_PRESET } from '../../presets/lifeProfilePreset';
import { formatBackendAnnotatedValue } from '../valueFormat';
import type { SpinProject, WheelConfig } from '../types';

describe('ExpressionEvaluator', () => {
  const evaluator = new ExpressionEvaluator();

  it('支持算术运算、比较、三元运算与 @变量 引用', () => {
    const scope = {
      variables: { 性别: '男', 身高: 180 },
      locals: { x: 10 },
    };
    expect(evaluator.evaluateNumber('@性别 == "男" ? 175 : 163', scope)).toBe(175);
    expect(evaluator.evaluateNumber('@身高 - 105', scope)).toBe(75);
    expect(evaluator.evaluateNumber('max(0, x * 2 - 5)', scope)).toBe(15);
  });

  it('支持 in() 与 contains() 条件函数', () => {
    const scope = { variables: { 学籍: '北京', 成长所在地: '直辖市核心区' } };
    expect(
      evaluator.evaluateBoolean('in(@学籍, "北京", "上海", "天津", "重庆")', scope)
    ).toBe(true);
    expect(
      evaluator.evaluateBoolean('contains(@成长所在地, "直辖市")', scope)
    ).toBe(true);
  });
});

describe('WheelEngine 联动与概率核心逻辑', () => {
  const engine = new WheelEngine();

  it('权重 <= 0 时自动隐藏：成长所在地随 @学籍 在普通省与直辖市间自动变身', () => {
    const cityWheel = LIFE_PROFILE_PRESET.wheels.find((w) => w.id === 'w_city_tier')!;

    // 场景 1：抽到湖南 -> 仅展示普通省 4 个选项，自动隐藏直辖市与特区 5 项
    const hunanCtx = engine.buildContext([
      {
        wheelId: 'w_origin',
        wheelName: '学籍',
        sliceId: 'prov_hunan',
        label: '湖南',
        value: '湖南',
        color: '#FF9F1C',
        timestamp: 1,
      },
    ]);
    const resHunan = engine.resolveWheel(cityWheel, LIFE_PROFILE_PRESET, hunanCtx);
    expect(resHunan.slices.map((s) => s.label)).toEqual([
      '省会城市',
      '普通地级市',
      '县城城区',
      '乡镇农村',
    ]);
    expect(resHunan.hiddenCount).toBe(5);

    // 场景 2：抽到北京 -> 自动切换为直辖市 3 个选项，其余 6 项隐藏
    const bjCtx = engine.buildContext([
      {
        wheelId: 'w_origin',
        wheelName: '学籍',
        sliceId: 'prov_bj',
        label: '北京',
        value: '北京',
        color: '#FF4D4F',
        timestamp: 2,
      },
    ]);
    const resBj = engine.resolveWheel(cityWheel, LIFE_PROFILE_PRESET, bjCtx);
    expect(resBj.slices.map((s) => s.label)).toEqual([
      '直辖市核心区',
      '直辖市近郊',
      '直辖市远郊',
    ]);
    expect(resBj.hiddenCount).toBe(6);
  });

  it('数字盘正态曲线中心随 @性别 与 @身高 动态偏移', () => {
    const heightWheel = LIFE_PROFILE_PRESET.wheels.find((w) => w.id === 'w_height')!;

    const maleCtx = engine.buildContext([
      {
        wheelId: 'w_gender',
        wheelName: '性别',
        sliceId: 'g_male',
        label: '男',
        value: '男',
        color: '#2F80ED',
        timestamp: 1,
      },
    ]);
    const femaleCtx = engine.buildContext([
      {
        wheelId: 'w_gender',
        wheelName: '性别',
        sliceId: 'g_female',
        label: '女',
        value: '女',
        color: '#F44BA8',
        timestamp: 2,
      },
    ]);

    const maleRes = engine.resolveWheel(heightWheel, LIFE_PROFILE_PRESET, maleCtx);
    const femaleRes = engine.resolveWheel(heightWheel, LIFE_PROFILE_PRESET, femaleCtx);

    const peakMale = maleRes.slices.reduce((a, b) => (b.probability > a.probability ? b : a));
    const peakFemale = femaleRes.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );

    expect(peakMale.value).toBe(175);
    expect(peakFemale.value).toBe(165); // 步长 5 时最接近 163 的离散点
  });

  it('自定义函数策略 f(x) 与 Phase 2 预留的标签乘数区均正常工作', () => {
    const customWheel: WheelConfig = {
      id: 'w_custom',
      name: '自定义测试',
      mode: 'numeric',
      numeric: { start: 1, end: 5, step: 1 },
      distribution: { type: 'custom', formula: '1 / x' },
    };
    const taggedWheel: WheelConfig = {
      id: 'w_tag',
      name: '标签测试',
      mode: 'text',
      items: [
        { id: 'a', label: '火球术', weight: 1, tags: ['火系'] },
        { id: 'b', label: '冰箭术', weight: 1, tags: ['冰系'] },
      ],
    };
    const project: SpinProject = {
      id: 'p_test',
      name: 'test',
      schemaVersion: 1,
      wheels: [customWheel, taggedWheel],
      globalTagRules: [
        { id: 'r1', name: '禁冰', matchTags: ['冰系'], multiplier: 0 },
        { id: 'r2', name: '火强', matchTags: ['火系'], multiplier: 3 },
      ],
    };

    const ctx = engine.buildContext([]);
    const resCustom = engine.resolveWheel(customWheel, project, ctx);
    expect(resCustom.slices[0].weight).toBeCloseTo(1);
    expect(resCustom.slices[4].weight).toBeCloseTo(0.2);

    const resTag = engine.resolveWheel(taggedWheel, project, ctx);
    expect(resTag.slices).toHaveLength(1);
    expect(resTag.slices[0].label).toBe('火球术');
    expect(resTag.slices[0].weight).toBe(3);
  });

  it('支持分支跳转：抽中带 jumpToWheelId 的选项自动推荐隐藏支线盘', () => {
    const destinyWheel = LIFE_PROFILE_PRESET.wheels.find((w) => w.id === 'w_destiny')!;
    const ctx = engine.buildContext([]);
    const res = engine.resolveWheel(destinyWheel, LIFE_PROFILE_PRESET, ctx);
    const mystery = res.slices.find((s) => s.id === 'd_mystery')!;
    const normal = res.slices.find((s) => s.id === 'd_normal')!;

    expect(
      engine.resolveNextWheelId(LIFE_PROFILE_PRESET, destinyWheel, mystery)
    ).toBe('w_secret_branch');
    // 非跳转选项不会误入 isBranchOnly 的隐藏支线
    expect(
      engine.resolveNextWheelId(LIFE_PROFILE_PRESET, destinyWheel, normal)
    ).toBeNull();
  });

  it('前置盘分列乘数（文本盘整盘模式）：不同列为不同选项配置独立乘数且计入 referencedVars', () => {
    const originWheel: WheelConfig = {
      id: 'w_origin',
      name: '学籍',
      mode: 'text',
      items: [
        { id: 'bj', label: '北京', weight: 1 },
        { id: 'tj', label: '天津', weight: 1 },
        { id: 'hn', label: '湖南', weight: 1 },
      ],
    };
    const jobWheel: WheelConfig = {
      id: 'w_job',
      name: '职业方向',
      mode: 'text',
      items: [
        { id: 'j_tech', label: '互联网', weight: 2 },
        { id: 'j_farm', label: '农业', weight: 1 },
        { id: 'j_art', label: '艺术', weight: 1 },
      ],
      sourceColumnRules: [
        {
          id: 'rule_origin',
          sourceWheelId: 'w_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'col_1',
              name: '第 1 列（京津）',
              values: ['北京', '天津'],
              defaultMultiplier: 1,
              itemMultipliers: {
                j_tech: 2.5,
                j_farm: 0,
              },
            },
          ],
        },
      ],
    };
    const project: SpinProject = {
      id: 'p_col_text',
      name: 'col_text',
      schemaVersion: 1,
      wheels: [originWheel, jobWheel],
    };

    const ctx = engine.buildContext([
      {
        wheelId: 'w_origin',
        wheelName: '学籍',
        sliceId: 'bj',
        label: '北京',
        value: '北京',
        color: '#FF4D4F',
        timestamp: 1,
      },
    ]);
    const res = engine.resolveWheel(jobWheel, project, ctx);

    expect(res.referencedVars).toContain('学籍');
    expect(res.hiddenCount).toBe(1);
    expect(res.slices.map((s) => s.id)).toEqual(['j_tech', 'j_art']);
    expect(res.slices.find((s) => s.id === 'j_tech')?.weight).toBeCloseTo(5);
    expect(res.slices.find((s) => s.id === 'j_art')?.weight).toBeCloseTo(1);
  });

  it('前置盘分列乘数（数字盘）：支持区间乘数与单个数值独立覆盖', () => {
    const genderWheel: WheelConfig = {
      id: 'w_gender',
      name: '性别',
      mode: 'text',
      items: [
        { id: 'm', label: '男', weight: 1 },
        { id: 'f', label: '女', weight: 1 },
      ],
    };
    const weightWheel: WheelConfig = {
      id: 'w_weight',
      name: '体重',
      mode: 'numeric',
      numeric: { start: 60, end: 90, step: 5, unit: 'kg' },
      distribution: { type: 'uniform' },
      sourceColumnRules: [
        {
          id: 'rule_gender_weight',
          sourceWheelId: 'w_gender',
          scope: 'wheel',
          columns: [
            {
              id: 'col_m',
              name: '男生列',
              values: ['男'],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'rng_1', min: 70, max: 90, multiplier: 3 }],
              itemMultipliers: {
                w_weight_num_75: 5,
              },
            },
          ],
        },
      ],
    };
    const project: SpinProject = {
      id: 'p_col_num',
      name: 'col_num',
      schemaVersion: 1,
      wheels: [genderWheel, weightWheel],
    };

    const ctx = engine.buildContext([
      {
        wheelId: 'w_gender',
        wheelName: '性别',
        sliceId: 'm',
        label: '男',
        value: '男',
        color: '#2F80ED',
        timestamp: 1,
      },
    ]);
    const res = engine.resolveWheel(weightWheel, project, ctx);

    expect(res.slices.find((s) => s.value === 65)?.weight).toBeCloseTo(1);
    expect(res.slices.find((s) => s.value === 70)?.weight).toBeCloseTo(3);
    expect(res.slices.find((s) => s.value === 75)?.weight).toBeCloseTo(5);
    expect(res.slices.find((s) => s.value === 90)?.weight).toBeCloseTo(3);
  });

  it('单选项（scope=item）仅作用于目标选项，其余选项保持不变', () => {
    const srcWheel: WheelConfig = {
      id: 'w_src',
      name: '出身',
      mode: 'text',
      items: [{ id: 's1', label: '书香门第', weight: 1 }],
    };
    const targetWheel: WheelConfig = {
      id: 'w_target',
      name: '特长',
      mode: 'text',
      items: [
        { id: 't_read', label: '博览群书', weight: 2 },
        { id: 't_sport', label: '运动健将', weight: 2 },
      ],
      sourceColumnRules: [
        {
          id: 'r_item',
          sourceWheelId: 'w_src',
          scope: 'item',
          targetItemId: 't_read',
          columns: [
            {
              id: 'c1',
              name: '第 1 列',
              values: ['书香门第'],
              defaultMultiplier: 4,
            },
          ],
        },
      ],
    };
    const project: SpinProject = {
      id: 'p_item',
      name: 'item',
      schemaVersion: 1,
      wheels: [srcWheel, targetWheel],
    };
    const ctx = engine.buildContext([
      {
        wheelId: 'w_src',
        wheelName: '出身',
        sliceId: 's1',
        label: '书香门第',
        value: '书香门第',
        color: '#00C48C',
        timestamp: 1,
      },
    ]);
    const res = engine.resolveWheel(targetWheel, project, ctx);

    expect(res.slices.find((s) => s.id === 't_read')?.weight).toBeCloseTo(8);
    expect(res.slices.find((s) => s.id === 't_sport')?.weight).toBeCloseTo(2);
  });

  it('多前置盘叠加：支持默认「加加（additive）」与「乘加（multiplicative）」，且 ×0 直接隐藏', () => {
    const wA: WheelConfig = {
      id: 'w_a',
      name: '盘A',
      mode: 'text',
      items: [{ id: 'a1', label: 'A1', weight: 1 }],
    };
    const wB: WheelConfig = {
      id: 'w_b',
      name: '盘B',
      mode: 'text',
      items: [{ id: 'b1', label: 'B1', weight: 1 }],
    };

    const makeTarget = (mode?: 'additive' | 'multiplicative', bZero = false): WheelConfig => ({
      id: 'w_res',
      name: '结果',
      mode: 'text',
      columnRuleStackMode: mode,
      items: [
        { id: 'opt_1', label: '高倍组合(2与3)', weight: 1 },
        { id: 'opt_2', label: '增减抵消(1.5与0.5)', weight: 1 },
        { id: 'opt_3', label: '含零隐藏(3与0)', weight: 1 },
      ],
      sourceColumnRules: [
        {
          id: 'r_a',
          sourceWheelId: 'w_a',
          scope: 'wheel',
          columns: [
            {
              id: 'ca1',
              name: 'A列',
              values: ['A1'],
              defaultMultiplier: 1,
              itemMultipliers: { opt_1: 2, opt_2: 1.5, opt_3: 3 },
            },
          ],
        },
        {
          id: 'r_b',
          sourceWheelId: 'w_b',
          scope: 'wheel',
          columns: [
            {
              id: 'cb1',
              name: 'B列',
              values: ['B1'],
              defaultMultiplier: 1,
              itemMultipliers: { opt_1: 3, opt_2: 0.5, opt_3: bZero ? 0 : 2 },
            },
          ],
        },
      ],
    });

    const ctx = engine.buildContext([
      { wheelId: 'w_a', wheelName: '盘A', sliceId: 'a1', label: 'A1', value: 'A1', color: '#FF4D4F', timestamp: 1 },
      { wheelId: 'w_b', wheelName: '盘B', sliceId: 'b1', label: 'B1', value: 'B1', color: '#2F80ED', timestamp: 2 },
    ]);

    // 1. 默认加加（未传 columnRuleStackMode 即为 additive）：
    // ×2 + ×3 -> 1 + (1 + 2) = ×4；×1.5 + ×0.5 -> 1 + (0.5 - 0.5) = ×1；含 ×0 直接隐藏
    const addWheel = makeTarget(undefined, true);
    const resAdd = engine.resolveWheel(
      addWheel,
      { id: 'p_add', name: 'add', schemaVersion: 1, wheels: [wA, wB, addWheel] },
      ctx
    );
    expect(resAdd.slices.find((s) => s.id === 'opt_1')?.weight).toBeCloseTo(4);
    expect(resAdd.slices.find((s) => s.id === 'opt_2')?.weight).toBeCloseTo(1);
    expect(resAdd.slices.find((s) => s.id === 'opt_3')).toBeUndefined();
    expect(resAdd.hiddenCount).toBe(1);

    // 2. 乘加（multiplicative）：×2 * ×3 = ×6；×1.5 * ×0.5 = ×0.75
    const mulWheel = makeTarget('multiplicative', false);
    const resMul = engine.resolveWheel(
      mulWheel,
      { id: 'p_mul', name: 'mul', schemaVersion: 1, wheels: [wA, wB, mulWheel] },
      ctx
    );
    expect(resMul.slices.find((s) => s.id === 'opt_1')?.weight).toBeCloseTo(6);
    expect(resMul.slices.find((s) => s.id === 'opt_2')?.weight).toBeCloseTo(0.75);
    expect(resMul.slices.find((s) => s.id === 'opt_3')?.weight).toBeCloseTo(6);
  });

  it('数字盘分列分布偏移：正态曲线中心与宽度跨多前置盘累加偏移', () => {
    const genderWheel: WheelConfig = {
      id: 'w_gender',
      name: '性别',
      mode: 'text',
      items: [
        { id: 'm', label: '男', weight: 1 },
        { id: 'f', label: '女', weight: 1 },
      ],
    };
    const originWheel: WheelConfig = {
      id: 'w_origin',
      name: '学籍',
      mode: 'text',
      items: [{ id: 'ne', label: '东北', weight: 1 }],
    };
    const familyWheel: WheelConfig = {
      id: 'w_family',
      name: '家庭',
      mode: 'text',
      items: [{ id: 'sport', label: '体育世家', weight: 1 }],
    };
    const heightWheel: WheelConfig = {
      id: 'w_height',
      name: '身高',
      mode: 'numeric',
      numeric: { start: 150, end: 195, step: 5, unit: 'cm' },
      distribution: {
        type: 'normal',
        centerExpr: '@性别 == "女" ? 163 : 175',
        spread: 8,
      },
      sourceColumnRules: [
        {
          id: 'r_origin_delta',
          sourceWheelId: 'w_origin',
          scope: 'wheel',
          columns: [
            {
              id: 'c_ne',
              name: '东北列',
              values: ['东北'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 5, spreadDelta: 2 },
            },
          ],
        },
        {
          id: 'r_family_delta',
          sourceWheelId: 'w_family',
          scope: 'wheel',
          columns: [
            {
              id: 'c_sport',
              name: '体育世家列',
              values: ['体育世家'],
              defaultMultiplier: 1,
              distributionDelta: { centerDelta: 5 },
            },
          ],
        },
      ],
    };

    const project: SpinProject = {
      id: 'p_dist_delta',
      name: 'dist_delta',
      schemaVersion: 1,
      wheels: [genderWheel, originWheel, familyWheel, heightWheel],
    };
    const ctx = engine.buildContext([
      { wheelId: 'w_gender', wheelName: '性别', sliceId: 'm', label: '男', value: '男', color: '#2F80ED', timestamp: 1 },
      { wheelId: 'w_origin', wheelName: '学籍', sliceId: 'ne', label: '东北', value: '东北', color: '#FF4D4F', timestamp: 2 },
      { wheelId: 'w_family', wheelName: '家庭', sliceId: 'sport', label: '体育世家', value: '体育世家', color: '#00C48C', timestamp: 3 },
    ]);

    const res = engine.resolveWheel(heightWheel, project, ctx);
    const peak = res.slices.reduce((a, b) => (b.probability > a.probability ? b : a));
    // 175 + 5 + 5 = 185，且 spread 增至 10（z = (195-185)/10 = 1 => weight = exp(-0.5)）
    expect(peak.value).toBe(185);
    expect(res.slices.find((s) => s.value === 195)?.weight).toBeCloseTo(Math.exp(-0.5));
  });

  it('数字盘分列分布偏移：衰减陡峭度（steepnessDelta）与起止区间（startDelta/endDelta）调整生效', () => {
    const srcWheel: WheelConfig = {
      id: 'w_buff',
      name: '加成',
      mode: 'text',
      items: [
        { id: 'sharp', label: '极度稀有', weight: 1 },
        { id: 'flat', label: '更趋平缓', weight: 1 },
        { id: 'shift', label: '区间右移', weight: 1 },
      ],
    };
    const luckWheel: WheelConfig = {
      id: 'w_luck',
      name: '幸运',
      mode: 'numeric',
      numeric: { start: 1, end: 5, step: 1 },
      distribution: { type: 'decay', steepness: 2, direction: 'desc' },
      sourceColumnRules: [
        {
          id: 'r_luck',
          sourceWheelId: 'w_buff',
          scope: 'wheel',
          columns: [
            {
              id: 'c_sharp',
              name: '锐化列',
              values: ['极度稀有'],
              defaultMultiplier: 1,
              distributionDelta: { steepnessDelta: 2 },
            },
            {
              id: 'c_flat',
              name: '平缓列',
              values: ['更趋平缓'],
              defaultMultiplier: 1,
              distributionDelta: { steepnessDelta: -1 },
            },
          ],
        },
      ],
    };
    const boundsWheel: WheelConfig = {
      id: 'w_bounds',
      name: '范围',
      mode: 'numeric',
      numeric: { start: 40, end: 60, step: 10 },
      distribution: { type: 'uniform' },
      sourceColumnRules: [
        {
          id: 'r_bounds',
          sourceWheelId: 'w_buff',
          scope: 'wheel',
          columns: [
            {
              id: 'c_shift',
              name: '右移列',
              values: ['区间右移'],
              defaultMultiplier: 1,
              distributionDelta: { startDelta: 10, endDelta: 20 },
            },
          ],
        },
      ],
    };
    const project: SpinProject = {
      id: 'p_steep_bounds',
      name: 'steep_bounds',
      schemaVersion: 1,
      wheels: [srcWheel, luckWheel, boundsWheel],
    };

    const resSharp = engine.resolveWheel(
      luckWheel,
      project,
      engine.buildContext([
        { wheelId: 'w_buff', wheelName: '加成', sliceId: 'sharp', label: '极度稀有', value: '极度稀有', color: '#FF4D4F', timestamp: 1 },
      ])
    );
    const resFlat = engine.resolveWheel(
      luckWheel,
      project,
      engine.buildContext([
        { wheelId: 'w_buff', wheelName: '加成', sliceId: 'flat', label: '更趋平缓', value: '更趋平缓', color: '#2F80ED', timestamp: 1 },
      ])
    );
    expect(resSharp.slices[0].probability).toBeGreaterThan(resFlat.slices[0].probability);
    expect(resSharp.slices[4].probability).toBeLessThan(resFlat.slices[4].probability);

    const resShift = engine.resolveWheel(
      boundsWheel,
      project,
      engine.buildContext([
        { wheelId: 'w_buff', wheelName: '加成', sliceId: 'shift', label: '区间右移', value: '区间右移', color: '#00C48C', timestamp: 1 },
      ])
    );
    expect(resShift.slices.map((s) => s.value)).toEqual([50, 60, 70, 80]);
  });

  it('数字盘单值文字标注：界面显示文字，背后保持数字并生成标注文本，联动公式与分列仍按数字计算', () => {
    const weightWheel: WheelConfig = {
      id: 'w_weight_alias',
      name: '体重',
      mode: 'numeric',
      numeric: {
        start: 60,
        end: 75,
        step: 5,
        unit: 'kg',
        valueLabels: {
          '65': '中等体重',
        },
      },
      distribution: { type: 'uniform' },
    };
    const nextWheel: WheelConfig = {
      id: 'w_sport_alias',
      name: '运动推荐',
      mode: 'text',
      items: [
        { id: 'heavy', label: '力量训练', weightExpr: '@体重 >= 65 ? 5 : 0' },
        { id: 'light', label: '轻有氧', weight: 1 },
      ],
      sourceColumnRules: [
        {
          id: 'r_weight_col',
          sourceWheelId: 'w_weight_alias',
          scope: 'wheel',
          columns: [
            {
              id: 'c_mid',
              name: '中等体重量级',
              values: [65],
              defaultMultiplier: 2,
            },
          ],
        },
      ],
    };
    const targetNumWheel: WheelConfig = {
      id: 'w_bmi_target',
      name: '目标数值',
      mode: 'numeric',
      numeric: { start: 10, end: 30, step: 10 },
      distribution: { type: 'uniform' },
      sourceColumnRules: [
        {
          id: 'r_bmi_col',
          sourceWheelId: 'w_weight_alias',
          scope: 'wheel',
          columns: [
            {
              id: 'c_mid2',
              name: '体重65kg列',
              values: [65],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'rng_20', min: 20, max: 30, multiplier: 4 }],
            },
          ],
        },
      ],
    };

    const project: SpinProject = {
      id: 'p_num_alias',
      name: 'num_alias',
      schemaVersion: 1,
      wheels: [weightWheel, nextWheel, targetNumWheel],
    };

    const resWeight = engine.resolveWheel(weightWheel, project, engine.buildContext([]));
    const slice65 = resWeight.slices.find((s) => s.value === 65)!;
    const slice70 = resWeight.slices.find((s) => s.value === 70)!;

    expect(slice65.label).toBe('中等体重');
    expect(slice65.value).toBe(65);
    expect(slice65.rawValueLabel).toBe('65kg');
    expect(formatBackendAnnotatedValue(slice65.label, slice65.value, slice65.rawValueLabel)).toBe(
      '65kg（标注：中等体重）'
    );

    // 未配置别名的 70kg 不生成冗余标注
    expect(slice70.label).toBe('70kg');
    expect(slice70.rawValueLabel).toBeUndefined();
    expect(formatBackendAnnotatedValue(slice70.label, slice70.value, slice70.rawValueLabel)).toBe(
      '70kg'
    );

    const ctx = engine.buildContext([
      {
        wheelId: weightWheel.id,
        wheelName: weightWheel.name,
        sliceId: slice65.id,
        label: slice65.label,
        value: slice65.value,
        rawValueLabel: slice65.rawValueLabel,
        color: slice65.color,
        timestamp: 1,
      },
    ]);

    const resNext = engine.resolveWheel(nextWheel, project, ctx);
    // `@体重 >= 65 ? 5 : 0` 求值为 5，再命中分列乘数 ×2 -> 10
    expect(resNext.slices.find((s) => s.id === 'heavy')?.weight).toBeCloseTo(10);
    expect(resNext.slices.find((s) => s.id === 'light')?.weight).toBeCloseTo(2);

    const resTargetNum = engine.resolveWheel(targetNumWheel, project, ctx);
    expect(resTargetNum.slices.find((s) => s.value === 20)?.weight).toBeCloseTo(4);
  });

  it('数字盘区间文字标注：支持区间映射到文字，且单值标注优先级高于区间标注', () => {
    const weightWheel: WheelConfig = {
      id: 'w_range_label',
      name: '体重区间',
      mode: 'numeric',
      numeric: {
        start: 60,
        end: 75,
        step: 5,
        unit: 'kg',
        rangeLabels: [{ id: 'rl_1', min: 60, max: 70, label: '中等体重' }],
        valueLabels: { '65': '标准体重' },
      },
      distribution: { type: 'uniform' },
    };
    const project: SpinProject = {
      id: 'p_range_label',
      name: 'range_label',
      schemaVersion: 1,
      wheels: [weightWheel],
    };

    const res = engine.resolveWheel(weightWheel, project, engine.buildContext([]));
    const s60 = res.slices.find((s) => s.value === 60)!;
    const s65 = res.slices.find((s) => s.value === 65)!;
    const s70 = res.slices.find((s) => s.value === 70)!;
    const s75 = res.slices.find((s) => s.value === 75)!;

    expect(s60).toMatchObject({ label: '中等体重', value: 60, rawValueLabel: '60kg' });
    expect(s65).toMatchObject({ label: '标准体重', value: 65, rawValueLabel: '65kg' });
    expect(s70).toMatchObject({ label: '中等体重', value: 70, rawValueLabel: '70kg' });
    expect(s75.label).toBe('75kg');
    expect(s75.rawValueLabel).toBeUndefined();
  });

  it('文本选项盘绑定背后数值：显示文字但以真实数字驱动下游公式与数字分列', () => {
    const tierWheel: WheelConfig = {
      id: 'w_tier',
      name: '体重',
      mode: 'text',
      items: [
        { id: 't_mid', label: '中等体重', value: 65, weight: 1 },
        { id: 't_heavy', label: '偏重', value: 85, weight: 1 },
      ],
    };
    const calcWheel: WheelConfig = {
      id: 'w_calc',
      name: '目标指数',
      mode: 'numeric',
      numeric: { start: 50, end: 70, step: 10 },
      distribution: { type: 'normal', centerExpr: '@体重 - 5', spread: 5 },
      sourceColumnRules: [
        {
          id: 'r_tier_num',
          sourceWheelId: 'w_tier',
          scope: 'wheel',
          columns: [
            {
              id: 'c_tier65',
              name: '65档列',
              values: [65],
              defaultMultiplier: 1,
              numericRanges: [{ id: 'rng_60', min: 60, max: 60, multiplier: 3 }],
            },
          ],
        },
      ],
    };

    const project: SpinProject = {
      id: 'p_text_num',
      name: 'text_num',
      schemaVersion: 1,
      wheels: [tierWheel, calcWheel],
    };

    const resTier = engine.resolveWheel(tierWheel, project, engine.buildContext([]));
    const mid = resTier.slices.find((s) => s.id === 't_mid')!;
    expect(mid.label).toBe('中等体重');
    expect(mid.value).toBe(65);
    expect(mid.rawValueLabel).toBe('65');
    expect(formatBackendAnnotatedValue(mid.label, mid.value, mid.rawValueLabel)).toBe(
      '65（标注：中等体重）'
    );

    const ctx = engine.buildContext([
      {
        wheelId: tierWheel.id,
        wheelName: tierWheel.name,
        sliceId: mid.id,
        label: mid.label,
        value: mid.value,
        rawValueLabel: mid.rawValueLabel,
        color: mid.color,
        timestamp: 1,
      },
    ]);
    const resCalc = engine.resolveWheel(calcWheel, project, ctx);
    // centerExpr = 65 - 5 = 60 -> 峰值在 60 且再乘以 ×3 -> 3
    expect(resCalc.slices.find((s) => s.value === 60)?.weight).toBeCloseTo(3);
  });
});
