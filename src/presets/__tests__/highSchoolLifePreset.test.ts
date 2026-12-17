import { describe, expect, it } from 'vitest';
import { WheelEngine } from '../../core/WheelEngine';
import { ExpressionEvaluator } from '../../core/expression/ExpressionEvaluator';
import type { SpinRecord } from '../../core/types';
import {
  exportProjectToJson,
  importProjectFromJson,
  resolveInitialProject,
} from '../../store/StorageAdapter';
import {
  BUILTIN_PRESETS,
  DEFAULT_PRESET,
  HIGH_SCHOOL_LIFE_PRESET,
  LIFE_PROFILE_PRESET,
  clonePreset,
  findBuiltinPreset,
} from '../index';

function rec(
  wheelId: string,
  wheelName: string,
  value: string | number,
  label = String(value)
): SpinRecord {
  return {
    wheelId,
    wheelName,
    sliceId: `test_${wheelId}`,
    label,
    value,
    color: '#2F80ED',
    timestamp: 1,
  };
}

describe('HIGH_SCHOOL_LIFE_PRESET 数据与引用完整性', () => {
  const engine = new WheelEngine();
  const evaluator = new ExpressionEvaluator();
  const wheels = HIGH_SCHOOL_LIFE_PRESET.wheels;
  const wheelById = new Map(wheels.map((w) => [w.id, w]));
  const wheelNames = new Set(wheels.map((w) => w.name));

  it('包含 8 大分区共 94 个转盘，且 ID、名称与选项 ID 唯一合规', () => {
    expect(wheels.length).toBe(94);

    const zones = new Set(wheels.map((w) => w.zone));
    expect(zones.size).toBe(8);

    const ids = new Set<string>();
    const names = new Set<string>();
    const validVarNameRe = /^[\p{L}\p{N}_]+$/u;

    for (const w of wheels) {
      expect(ids.has(w.id)).toBe(false);
      ids.add(w.id);

      expect(names.has(w.name)).toBe(false);
      names.add(w.name);

      // 确保所有转盘名可直接作为 @转盘名 在表达式中使用
      expect(validVarNameRe.test(w.name)).toBe(true);

      if (w.mode === 'text') {
        expect((w.items ?? []).length).toBeGreaterThan(0);
        const itemIds = new Set<string>();
        for (const item of w.items ?? []) {
          expect(itemIds.has(item.id)).toBe(false);
          itemIds.add(item.id);
        }
      }
    }
  });

  it('全部跳转目标、分列乘数引用、选项覆盖与表达式均合法且长度 < 500', () => {
    const checkExpr = (expr: string | undefined) => {
      if (!expr || !expr.trim()) return;
      expect(expr.length).toBeLessThan(500);
      for (const varName of evaluator.extractReferencedVars(expr)) {
        expect(wheelNames.has(varName)).toBe(true);
      }
      // 确保空上下文与示例变量下都能安全求值而不抛出语法错误
      expect(() =>
        evaluator.evaluate(expr, { variables: {}, locals: { x: 80, i: 0, n: 10 } })
      ).not.toThrow();
    };

    for (const w of wheels) {
      if (w.defaultNextWheelId) {
        expect(wheelById.has(w.defaultNextWheelId)).toBe(true);
      }

      if (w.mode === 'text') {
        const itemIdSet = new Set((w.items ?? []).map((it) => it.id));
        for (const item of w.items ?? []) {
          if (item.jumpToWheelId) {
            expect(wheelById.has(item.jumpToWheelId)).toBe(true);
          }
          checkExpr(item.weightExpr);
        }

        for (const rule of w.sourceColumnRules ?? []) {
          const src = wheelById.get(rule.sourceWheelId);
          expect(src).toBeDefined();
          const catalogValues = new Set(
            engine.getWheelOptionCatalog(src!).map((opt) => String(opt.value))
          );
          const seenRuleValues = new Set<string>();
          for (const col of rule.columns) {
            expect(col.values.length).toBeGreaterThan(0);
            for (const v of col.values) {
              const key = String(v);
              expect(catalogValues.has(key)).toBe(true);
              expect(seenRuleValues.has(key)).toBe(false);
              seenRuleValues.add(key);
            }
            for (const targetItemId of Object.keys(col.itemMultipliers ?? {})) {
              expect(itemIdSet.has(targetItemId)).toBe(true);
            }
          }
        }
      } else {
        checkExpr(w.numeric?.startExpr);
        checkExpr(w.numeric?.endExpr);
        checkExpr(w.distribution?.centerExpr);
        checkExpr(w.distribution?.formula);

        for (const rule of w.sourceColumnRules ?? []) {
          const src = wheelById.get(rule.sourceWheelId);
          expect(src).toBeDefined();
          const catalogValues = new Set(
            engine.getWheelOptionCatalog(src!).map((opt) => String(opt.value))
          );
          const seenRuleValues = new Set<string>();
          for (const col of rule.columns) {
            expect(col.values.length).toBeGreaterThan(0);
            for (const v of col.values) {
              const key = String(v);
              expect(catalogValues.has(key)).toBe(true);
              expect(seenRuleValues.has(key)).toBe(false);
              seenRuleValues.add(key);
            }
          }
        }
      }
    }
  });

  it('空上下文下单抽任意一盘都不会为空，且概率归一化总和为 1', () => {
    const emptyCtx = engine.buildContext([]);
    for (const w of wheels) {
      const resolved = engine.resolveWheel(w, HIGH_SCHOOL_LIFE_PRESET, emptyCtx);
      expect(resolved.isEmpty).toBe(false);
      expect(resolved.slices.length).toBeGreaterThan(0);
      const sumProb = resolved.slices.reduce((acc, s) => acc + s.probability, 0);
      expect(sumProb).toBeCloseTo(1, 5);
    }
  });
});

describe('HIGH_SCHOOL_LIFE_PRESET 核心联动、自动隐藏与支线跳转', () => {
  const engine = new WheelEngine();
  const findWheel = (id: string) =>
    HIGH_SCHOOL_LIFE_PRESET.wheels.find((w) => w.id === id)!;

  it('成长所在地随 @学籍 自动隐藏不适用选项（北京 vs 湖南）', () => {
    const cityWheel = findWheel('hs_city_tier');

    const bjRes = engine.resolveWheel(
      cityWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_origin', '学籍', '北京')])
    );
    expect(bjRes.slices.map((s) => s.label)).toEqual([
      '直辖市核心区',
      '直辖市近郊',
      '直辖市远郊',
    ]);
    expect(bjRes.hiddenCount).toBe(6);

    const hnRes = engine.resolveWheel(
      cityWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_origin', '学籍', '湖南')])
    );
    expect(hnRes.slices.map((s) => s.label)).toEqual([
      '省会城市',
      '普通地级市',
      '县城城区',
      '乡镇农村',
    ]);
    expect(hnRes.hiddenCount).toBe(5);
  });

  it('合并后的身高与体重数字盘随 @性别 与 @身高 动态偏移峰值', () => {
    const heightWheel = findWheel('hs_height');
    const weightWheel = findWheel('hs_weight');

    const femaleHeight = engine.resolveWheel(
      heightWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_gender', '性别', '女')])
    );
    const maleHeight = engine.resolveWheel(
      heightWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_gender', '性别', '男')])
    );
    const peakFemaleH = femaleHeight.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    const peakMaleH = maleHeight.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    expect(peakFemaleH.value).toBe(160);
    expect(peakMaleH.value).toBe(175);

    const femaleWeight = engine.resolveWheel(
      weightWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_gender', '性别', '女'),
        rec('hs_height', '身高', 160),
      ])
    );
    const peakFemaleW = femaleWeight.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    expect(peakFemaleW.value).toBe(50); // 160 - 109 = 51 -> 50kg
  });

  it('家庭背景按情况跳过父亲学历或父母双方学历', () => {
    const bgWheel = findWheel('hs_family_bg');
    const bgRes = engine.resolveWheel(
      bgWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([])
    );

    const singleSlice = bgRes.slices.find((s) => s.label === '单亲家庭')!;
    const orphanSlice = bgRes.slices.find((s) => s.label === '孤儿')!;
    const normalSlice = bgRes.slices.find((s) => s.label === '正常家庭')!;

    expect(
      engine.resolveNextWheelId(HIGH_SCHOOL_LIFE_PRESET, bgWheel, singleSlice)
    ).toBe('hs_mother_edu');
    expect(
      engine.resolveNextWheelId(HIGH_SCHOOL_LIFE_PRESET, bgWheel, orphanSlice)
    ).toBe('hs_economy');
    expect(
      engine.resolveNextWheelId(HIGH_SCHOOL_LIFE_PRESET, bgWheel, normalSlice)
    ).toBe('hs_father_edu');
  });

  it('情绪特点2 与 行为习惯2 自动隐藏第一轮已抽结果防止重复', () => {
    const mood2Res = engine.resolveWheel(
      findWheel('hs_mood_2'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_mood_1', '情绪特点1', '松弛')])
    );
    expect(mood2Res.hiddenCount).toBe(1);
    expect(mood2Res.slices.some((s) => s.label === '松弛')).toBe(false);

    const habit2Res = engine.resolveWheel(
      findWheel('hs_habit_2'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_habit_1', '行为习惯1', '卷王')])
    );
    expect(habit2Res.hiddenCount).toBe(1);
    expect(habit2Res.slices.some((s) => s.label === '卷王')).toBe(false);
  });

  it('起床时间自动隐藏晚于/等于到校时间项，入睡时间动态起点不早于放学时间', () => {
    const wakeRes = engine.resolveWheel(
      findWheel('hs_wake_time'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_school_start', '学校规定到校时间', 360, '6:00')])
    );
    const wakeLabels = wakeRes.slices.map((s) => s.label);
    expect(wakeLabels).not.toContain('6:10');
    expect(wakeLabels).not.toContain('6:30');
    expect(wakeLabels).not.toContain('6:50');
    expect(wakeLabels).not.toContain('7:10');
    expect(wakeLabels).not.toContain('7:30');
    expect(wakeRes.hiddenCount).toBe(5);

    const sleepRes = engine.resolveWheel(
      findWheel('hs_sleep_time'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_school_end', '放学时间', 1350, '22:30')])
    );
    expect(sleepRes.slices.map((s) => s.label)).not.toContain('22:00');
    expect(sleepRes.slices[0]?.value).toBe(1350);
  });

  it('选科联动：历史方向隐藏物理专业类，选科组合自动隐藏未选科目的课代表', () => {
    const histComboCtx = engine.buildContext([
      rec('hs_track', '选科方向', '历史方向'),
      rec('hs_combo', '选科组合', '历政生'),
    ]);

    const comboRes = engine.resolveWheel(
      findWheel('hs_combo'),
      HIGH_SCHOOL_LIFE_PRESET,
      histComboCtx
    );
    expect(comboRes.slices.length).toBe(6);
    expect(comboRes.slices.every((s) => s.label.startsWith('历'))).toBe(true);

    const repRes = engine.resolveWheel(
      findWheel('hs_post_rep_subj'),
      HIGH_SCHOOL_LIFE_PRESET,
      histComboCtx
    );
    expect(repRes.slices.map((s) => s.label)).toEqual([
      '语文',
      '数学',
      '英语',
      '生物',
      '历史',
      '政治',
    ]);

    const majorRes = engine.resolveWheel(
      findWheel('hs_admit_major'),
      HIGH_SCHOOL_LIFE_PRESET,
      histComboCtx
    );
    expect(majorRes.slices.length).toBe(17);
    expect(majorRes.slices.some((s) => s.label === '计算机类')).toBe(false);
    expect(majorRes.slices.some((s) => s.label === '汉语言文学')).toBe(true);
  });

  it('处分原因根据是否住校与是否恋爱自动隐藏「没叠被子」与「早恋」', () => {
    const res = engine.resolveWheel(
      findWheel('hs_punish_reason'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_boarding', '是否住校', '否'),
        rec('hs_love_yn', '是否谈过恋爱', '否'),
      ])
    );
    const labels = res.slices.map((s) => s.label);
    expect(labels).not.toContain('没叠被子');
    expect(labels).not.toContain('早恋');
    expect(res.hiddenCount).toBe(2);
    expect(labels.length).toBe(13);
  });

  it('成绩与模考/高考分数随学校层次、重点班与前置分数显著正向传递', () => {
    const g2Wheel = findWheel('hs_g2_best');
    const baseScores = [
      rec('hs_post_math', '选科后数学', 105, '100-110'),
      rec('hs_post_chinese', '选科后语文', 105, '100-110'),
      rec('hs_post_english', '选科后英语', 105, '100-110'),
      rec('hs_post_first_elec', '首选科目原始分', 75, '70-80'),
      rec('hs_post_second_elec', '再选科目1原始分', 75, '70-80'),
      rec('hs_post_third_elec', '再选科目2原始分', 75, '70-80'),
    ];

    const keySchoolRes = engine.resolveWheel(
      g2Wheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        ...baseScores,
        rec('hs_school_tier', '高中学校水平', 5, '省级重点'),
        rec('hs_key_class', '是否进入重点班', '是'),
        rec('hs_iq', '智商', 7, 'SSS'),
      ])
    );
    const weakSchoolRes = engine.resolveWheel(
      g2Wheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        ...baseScores,
        rec('hs_school_tier', '高中学校水平', 1, '差点没考上'),
        rec('hs_key_class', '是否进入重点班', '否'),
        rec('hs_iq', '智商', 1, 'E'),
      ])
    );

    const peakKey = keySchoolRes.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    const peakWeak = weakSchoolRes.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    expect(Number(peakKey.value)).toBeGreaterThan(Number(peakWeak.value));

    const mock1Res = engine.resolveWheel(
      findWheel('hs_g3_mock1'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_g2_best', '高二最高分数', 640)])
    );
    const mock1Peak = mock1Res.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    expect(Number(mock1Peak.value)).toBeGreaterThanOrEqual(640);

    const gaokaoRes = engine.resolveWheel(
      findWheel('hs_gaokao'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_g3_mock3', '高三三模分数', 660),
        rec('hs_physique', '身体素质', 7, 'SSS（铁人）'),
      ])
    );
    const gaokaoPeak = gaokaoRes.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    expect(Number(gaokaoPeak.value)).toBeGreaterThanOrEqual(660);

    const retakeRes = engine.resolveWheel(
      findWheel('hs_gaokao_retake'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([rec('hs_gaokao', '高考分数', 500)])
    );
    const retakePeak = retakeRes.slices.reduce((a, b) =>
      b.probability > a.probability ? b : a
    );
    expect(Number(retakePeak.value)).toBeGreaterThan(500);
  });

  it('未触发支线时自动跳过 isBranchOnly 转盘，末盘选否直接收束流程', () => {
    const checkNoJump = (wheelId: string, expectedNextId: string | null) => {
      const w = findWheel(wheelId);
      const res = engine.resolveWheel(
        w,
        HIGH_SCHOOL_LIFE_PRESET,
        engine.buildContext([])
      );
      const noSlice = res.slices.find((s) => s.label === '否')!;
      expect(
        engine.resolveNextWheelId(HIGH_SCHOOL_LIFE_PRESET, w, noSlice)
      ).toBe(expectedNextId);
    };

    checkNoJump('hs_specialty_yn', 'hs_pre_cadre_yn');
    checkNoJump('hs_sports_yn', 'hs_art_yn');
    checkNoJump('hs_love_yn', 'hs_teacher_att');
    checkNoJump('hs_retake_yn', null);
  });

  it('全链路地域联动：南北身高、教育模式/时差、性格社交与复读倾向符合地域特征', () => {
    const probOf = (
      wheelId: string,
      province: string,
      label: string,
      extraRecords: SpinRecord[] = []
    ) => {
      const res = engine.resolveWheel(
        findWheel(wheelId),
        HIGH_SCHOOL_LIFE_PRESET,
        engine.buildContext([rec('hs_origin', '学籍', province), ...extraRecords])
      );
      return res.slices.find((s) => s.label === label)?.probability ?? 0;
    };

    const peakValOf = (
      wheelId: string,
      province: string,
      extraRecords: SpinRecord[] = []
    ) => {
      const res = engine.resolveWheel(
        findWheel(wheelId),
        HIGH_SCHOOL_LIFE_PRESET,
        engine.buildContext([rec('hs_origin', '学籍', province), ...extraRecords])
      );
      const peak = res.slices.reduce((a, b) =>
        b.probability > a.probability ? b : a
      );
      return Number(peak.value);
    };

    // 1. 南北身高差：同为男生，山东峰值 > 广西峰值
    expect(
      peakValOf('hs_height', '山东', [rec('hs_gender', '性别', '男')])
    ).toBeGreaterThan(
      peakValOf('hs_height', '广西', [rec('hs_gender', '性别', '男')])
    );

    // 2. 教育生态与作息时差：河北衡水模式概率远高于北京；新疆/北京到校显著晚于河北；河北放学晚于北京
    expect(probOf('hs_school_mode', '河北', '衡水模式')).toBeGreaterThan(
      probOf('hs_school_mode', '北京', '衡水模式') * 5
    );
    expect(peakValOf('hs_school_start', '新疆')).toBeGreaterThan(
      peakValOf('hs_school_start', '河北')
    );
    expect(peakValOf('hs_school_start', '北京')).toBeGreaterThan(
      peakValOf('hs_school_start', '河北')
    );
    expect(peakValOf('hs_school_end', '河北')).toBeGreaterThan(
      peakValOf('hs_school_end', '北京')
    );

    // 3. 地域风土与高考/复读格局：黑龙江更社牛、四川更松弛、河南更易复读
    expect(probOf('hs_social', '黑龙江', '社牛')).toBeGreaterThan(
      probOf('hs_social', '上海', '社牛') * 3
    );
    expect(probOf('hs_mood_1', '四川', '松弛')).toBeGreaterThan(
      probOf('hs_mood_1', '河北', '松弛') * 3
    );
    expect(probOf('hs_retake_yn', '河南', '是')).toBeGreaterThan(
      probOf('hs_retake_yn', '北京', '是') * 3
    );
  });

  it('选科方向与选科组合深度联动选科前物理/历史及四门再选科成绩', () => {
    const phyTrackRes = engine.resolveWheel(
      findWheel('hs_track'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_pre_physics', '选科前物理', 95, '90-100'),
        rec('hs_pre_history', '选科前历史', 30, '20-40'),
      ])
    );
    expect(
      phyTrackRes.slices.find((s) => s.label === '物理方向')!.probability
    ).toBeGreaterThan(0.9);

    const chemBioRes = engine.resolveWheel(
      findWheel('hs_combo'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_track', '选科方向', '物理方向'),
        rec('hs_pre_chem', '选科前化学', 95, '90-100'),
        rec('hs_pre_bio', '选科前生物', 95, '90-100'),
        rec('hs_pre_geo', '选科前地理', 15, '20以下'),
        rec('hs_pre_politics', '选科前政治', 15, '20以下'),
      ])
    );
    const geoPolRes = engine.resolveWheel(
      findWheel('hs_combo'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_track', '选科方向', '物理方向'),
        rec('hs_pre_chem', '选科前化学', 15, '20以下'),
        rec('hs_pre_bio', '选科前生物', 15, '20以下'),
        rec('hs_pre_geo', '选科前地理', 95, '90-100'),
        rec('hs_pre_politics', '选科前政治', 95, '90-100'),
      ])
    );

    const whsChemBio = chemBioRes.slices.find((s) => s.label === '物化生')!.probability;
    const wzdChemBio = chemBioRes.slices.find((s) => s.label === '物政地')!.probability;
    const whsGeoPol = geoPolRes.slices.find((s) => s.label === '物化生')!.probability;
    const wzdGeoPol = geoPolRes.slices.find((s) => s.label === '物政地')!.probability;

    expect(whsChemBio).toBeGreaterThan(whsGeoPol * 4);
    expect(wzdGeoPol).toBeGreaterThan(wzdChemBio * 3);
  });

  it('到校时间支持到 8:00，且「是否有晚自习」控制放学时间在 16:00-19:00 与深夜间切换', () => {
    const startCatalog = engine.getWheelOptionCatalog(findWheel('hs_school_start'));
    expect(startCatalog.some((opt) => opt.label === '8:00' && opt.value === 480)).toBe(
      true
    );

    // 自由轻松+一般学校+北京 -> 更可能没有晚自习；衡水+河北+住校 -> 几乎必有晚自习
    const freeEveningRes = engine.resolveWheel(
      findWheel('hs_evening_study'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_origin', '学籍', '北京'),
        rec('hs_school_tier', '高中学校水平', 2, '一般水平'),
        rec('hs_school_mode', '学校管理模式', '自由轻松'),
        rec('hs_boarding', '是否住校', '否'),
      ])
    );
    const strictEveningRes = engine.resolveWheel(
      findWheel('hs_evening_study'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_origin', '学籍', '河北'),
        rec('hs_school_tier', '高中学校水平', 5, '省级重点'),
        rec('hs_school_mode', '学校管理模式', '衡水模式'),
        rec('hs_boarding', '是否住校', '是'),
      ])
    );
    expect(
      freeEveningRes.slices.find((s) => s.label === '否')!.probability
    ).toBeGreaterThan(0.9);
    expect(
      strictEveningRes.slices.find((s) => s.label === '是')!.probability
    ).toBeGreaterThan(0.98);

    // 无晚自习时放学时间严格限定在 16:00 (960) ~ 19:00 (1140)
    const earlyEndRes = engine.resolveWheel(
      findWheel('hs_school_end'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_origin', '学籍', '北京'),
        rec('hs_school_mode', '学校管理模式', '自由轻松'),
        rec('hs_evening_study', '是否有晚自习', '否'),
      ])
    );
    const earlyVals = earlyEndRes.slices.map((s) => Number(s.value));
    expect(Math.min(...earlyVals)).toBe(960);
    expect(Math.max(...earlyVals)).toBe(1140);
    expect(earlyEndRes.slices.map((s) => s.label)).toContain('16:00');
    expect(earlyEndRes.slices.map((s) => s.label)).toContain('19:00');

    // 有晚自习时放学时间落在 21:00 (1260) ~ 23:00 (1380)
    const lateEndRes = engine.resolveWheel(
      findWheel('hs_school_end'),
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_origin', '学籍', '河北'),
        rec('hs_school_mode', '学校管理模式', '衡水模式'),
        rec('hs_evening_study', '是否有晚自习', '是'),
      ])
    );
    const lateVals = lateEndRes.slices.map((s) => Number(s.value));
    expect(Math.min(...lateVals)).toBe(1260);
    expect(Math.max(...lateVals)).toBe(1380);
  });

  it('高分录取院校与省份联动：700+清北主导且不落贵州、复交在700急剧压缩、低一档保留约1%捡漏、600以下切换层次', () => {
    const univWheel = findWheel('hs_admit_univ');
    const provWheel = findWheel('hs_admit_prov');

    const univProbs = (records: SpinRecord[]) => {
      const res = engine.resolveWheel(
        univWheel,
        HIGH_SCHOOL_LIFE_PRESET,
        engine.buildContext(records)
      );
      expect(res.isEmpty).toBe(false);
      return new Map(res.slices.map((s) => [s.label, s.probability]));
    };

    const sumLabels = (probMap: Map<string, number>, labels: string[]) =>
      labels.reduce((sum, label) => sum + (probMap.get(label) ?? 0), 0);

    const p700 = univProbs([rec('hs_gaokao', '高考分数', 700, '700以上')]);
    const p680 = univProbs([rec('hs_gaokao', '高考分数', 680)]);
    const p660 = univProbs([rec('hs_gaokao', '高考分数', 660)]);
    const p640 = univProbs([rec('hs_gaokao', '高考分数', 640)]);
    const p620 = univProbs([rec('hs_gaokao', '高考分数', 620)]);
    const p600 = univProbs([rec('hs_gaokao', '高考分数', 600)]);
    const p580 = univProbs([rec('hs_gaokao', '高考分数', 580)]);
    const p500 = univProbs([rec('hs_gaokao', '高考分数', 500)]);
    const p360 = univProbs([rec('hs_gaokao', '高考分数', 360)]);

    // 700+ 清北绝对主导，复交急剧压缩（相对 680 / 660 明显跳水），无 600 以下层次
    const qingbei700 = sumLabels(p700, ['清华大学', '北京大学']);
    const fujiao700 = sumLabels(p700, ['复旦大学', '上海交通大学']);
    expect(qingbei700).toBeGreaterThan(0.78);
    expect(fujiao700).toBeLessThan(0.12);
    expect(p700.get('高职专科院校') ?? 0).toBe(0);
    expect(p700.get('普通公办本科') ?? 0).toBe(0);

    // 680：清北竞争 + 复交巅峰；700 时复交相比 680/660 急剧压缩
    const qingbei680 = sumLabels(p680, ['清华大学', '北京大学']);
    const fujiao680 = sumLabels(p680, ['复旦大学', '上海交通大学']);
    expect(qingbei680).toBeGreaterThan(0.2);
    expect(qingbei680).toBeLessThan(0.4);
    expect(fujiao680).toBeGreaterThan(0.2);
    expect(fujiao700).toBeLessThan(fujiao680 * 0.45);

    // 660：复交与上位 985 主场，清北保留约 1% 捡漏
    const qingbei660 = sumLabels(p660, ['清华大学', '北京大学']);
    const fujiao660 = sumLabels(p660, ['复旦大学', '上海交通大学']);
    expect(qingbei660).toBeGreaterThan(0.005);
    expect(qingbei660).toBeLessThan(0.025);
    expect(fujiao660).toBeGreaterThan(0.12);
    expect(fujiao700).toBeLessThan(fujiao660 * 0.6);

    // 640：复交/华五等 Tier 2 保留约 1.5% 捡漏，清北已出局
    const t2Labels = [
      '复旦大学',
      '上海交通大学',
      '浙江大学',
      '南京大学',
      '中国科学技术大学',
      '中国人民大学',
      '中国科学院大学',
      '香港顶尖名校(港大/港中文等)',
    ];
    expect(sumLabels(p640, t2Labels)).toBeGreaterThan(0.008);
    expect(sumLabels(p640, t2Labels)).toBeLessThan(0.025);
    expect(p640.get('清华大学') ?? 0).toBe(0);
    expect(p640.get('北京大学') ?? 0).toBe(0);

    // 620 / 600 / 580：高一档均保留约 1% 捡漏概率
    const t3Labels = [
      '北京航空航天大学',
      '同济大学',
      '北京理工大学',
      '南开大学',
      '天津大学',
      '武汉大学',
      '华中科技大学',
      '西安交通大学',
      '哈尔滨工业大学',
      '东南大学',
      '中山大学',
      '北京师范大学',
      '电子科技大学',
      '厦门大学',
    ];
    const t4Labels = [
      '华南理工大学',
      '西北工业大学',
      '四川大学',
      '山东大学',
      '中南大学',
      '湖南大学',
      '华东师范大学',
      '大连理工大学',
      '中国农业大学',
      '重庆大学',
      '国防科技大学',
      '吉林大学',
    ];
    const t5_985Labels = [
      '东北大学',
      '兰州大学',
      '中国海洋大学',
      '中央民族大学',
      '西北农林科技大学',
    ];
    expect(sumLabels(p620, t3Labels)).toBeGreaterThan(0.006);
    expect(sumLabels(p620, t3Labels)).toBeLessThan(0.025);
    expect(sumLabels(p600, t4Labels)).toBeGreaterThan(0.006);
    expect(sumLabels(p600, t4Labels)).toBeLessThan(0.025);
    expect(sumLabels(p580, t5_985Labels)).toBeGreaterThan(0.006);
    expect(sumLabels(p580, t5_985Labels)).toBeLessThan(0.025);

    // 600 以下切为对应院校层次，不再出现 985 校名
    expect(p500.get('清华大学') ?? 0).toBe(0);
    expect(p500.get('普通公办本科')).toBeCloseTo(0.68, 5);
    expect(p360.get('高职专科院校')).toBeCloseTo(0.85, 5);

    // 省份干涉与高校真实省份锁定
    for (const score of [700, 680, 660]) {
      const provOnlyRes = engine.resolveWheel(
        provWheel,
        HIGH_SCHOOL_LIFE_PRESET,
        engine.buildContext([rec('hs_gaokao', '高考分数', score)])
      );
      expect(provOnlyRes.slices.some((s) => s.label === '贵州')).toBe(false);
      if (score === 700) {
        const bjProb = provOnlyRes.slices.find((s) => s.label === '北京')?.probability ?? 0;
        expect(bjProb).toBeGreaterThan(0.65);
      }
    }

    const thuProvRes = engine.resolveWheel(
      provWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_gaokao', '高考分数', 700, '700以上'),
        rec('hs_admit_univ', '录取院校', '清华大学'),
      ])
    );
    expect(thuProvRes.slices.map((s) => s.label)).toEqual(['北京']);

    const fduProvRes = engine.resolveWheel(
      provWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_gaokao', '高考分数', 660),
        rec('hs_admit_univ', '录取院校', '复旦大学'),
      ])
    );
    expect(fduProvRes.slices.map((s) => s.label)).toEqual(['上海']);

    // 逆向安全校验：即使 700 分搭配兰州大学，也不会因保底权重缺失而空盘
    const crossProvRes = engine.resolveWheel(
      provWheel,
      HIGH_SCHOOL_LIFE_PRESET,
      engine.buildContext([
        rec('hs_gaokao', '高考分数', 700, '700以上'),
        rec('hs_admit_univ', '录取院校', '兰州大学'),
      ])
    );
    expect(crossProvRes.isEmpty).toBe(false);
    expect(crossProvRes.slices.map((s) => s.label)).toEqual(['甘肃']);

    // 推荐流转顺序：高考分数 -> 录取院校 -> 录取院校所在省份
    expect(
      engine.resolveNextWheelId(HIGH_SCHOOL_LIFE_PRESET, findWheel('hs_gaokao'), null)
    ).toBe('hs_admit_univ');
    expect(
      engine.resolveNextWheelId(HIGH_SCHOOL_LIFE_PRESET, univWheel, null)
    ).toBe('hs_admit_prov');
  });
});

describe('预设注册中心与导出 JSON 文件一致性', () => {
  it('BUILTIN_PRESETS 包含新旧两套预设且默认套盘为随机高中人生', () => {
    expect(DEFAULT_PRESET.id).toBe(HIGH_SCHOOL_LIFE_PRESET.id);
    expect(BUILTIN_PRESETS.map((p) => p.id)).toEqual([
      HIGH_SCHOOL_LIFE_PRESET.id,
      LIFE_PROFILE_PRESET.id,
    ]);
    expect(findBuiltinPreset(LIFE_PROFILE_PRESET.id)?.name).toBe(
      LIFE_PROFILE_PRESET.name
    );

    const cloned = clonePreset(HIGH_SCHOOL_LIFE_PRESET);
    cloned.name = '已修改副本';
    expect(HIGH_SCHOOL_LIFE_PRESET.name).toBe('随机高中人生（深度联动版）');
  });

  it('导出的 presets/随机高中人生（深度联动版）.json 可无损导入并与预设完全一致', async () => {
    const fsModuleName = 'node:fs';
    const fs = (await import(/* @vite-ignore */ fsModuleName)) as {
      readFileSync(path: URL, encoding: 'utf8'): string;
    };
    const jsonUrl = new URL(
      '../../../presets/随机高中人生（深度联动版）.json',
      import.meta.url
    );
    const raw = fs.readFileSync(jsonUrl, 'utf8');
    const imported = importProjectFromJson(raw);

    expect(imported).toEqual(HIGH_SCHOOL_LIFE_PRESET);
    expect(exportProjectToJson(imported)).toBe(raw);
  });

  it('resolveInitialProject 自动升级未自定义旧缓存，并保护已自定义副本', () => {
    const staleCached = clonePreset(HIGH_SCHOOL_LIFE_PRESET);
    delete staleCached.presetRevision;
    staleCached.wheels = staleCached.wheels.slice(0, 5);

    const autoUpgraded = resolveInitialProject(
      staleCached,
      false,
      findBuiltinPreset,
      DEFAULT_PRESET
    );
    expect(autoUpgraded.status).toBe('auto-upgraded');
    expect(autoUpgraded.project.wheels.length).toBe(94);
    expect(autoUpgraded.project.presetRevision).toBe(
      HIGH_SCHOOL_LIFE_PRESET.presetRevision
    );

    const preservedCustom = resolveInitialProject(
      staleCached,
      true,
      findBuiltinPreset,
      DEFAULT_PRESET
    );
    expect(preservedCustom.status).toBe('update-available');
    expect(preservedCustom.project.wheels.length).toBe(5);
  });
});
