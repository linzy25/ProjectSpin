import { describe, expect, it } from 'vitest';
import { WheelEngine } from '../WheelEngine';
import { ExpressionEvaluator } from '../expression/ExpressionEvaluator';
import { LIFE_PROFILE_PRESET } from '../../presets/lifeProfilePreset';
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
});
