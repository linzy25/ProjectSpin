import { describe, expect, it } from 'vitest';
import {
  generateFormulaFromPreset,
  parseBatchTextToItems,
  serializeItemsToBatchText,
} from '../textBatchParser';
import { ExpressionEvaluator } from '../../../core/expression/ExpressionEvaluator';
import type { WheelItem } from '../../../core/types';

describe('textBatchParser 批量快写解析器', () => {
  it('正确解析普通选项、静态权重、中文冒号以及含三元冒号的动态公式', () => {
    const input = [
      '平平无奇打工人',
      '稀有奖励：0.5',
      '体校生 : @身高 >= 180 ? 5 : 0',
      '   ',
      '天选奇遇 : max(1, @幸运指数 * 1.2)',
    ].join('\n');

    const items = parseBatchTextToItems(input);
    expect(items).toHaveLength(4);

    expect(items[0]).toMatchObject({ label: '平平无奇打工人', weight: 1 });
    expect(items[0].weightExpr).toBeUndefined();

    expect(items[1]).toMatchObject({ label: '稀有奖励', weight: 0.5 });
    expect(items[1].weightExpr).toBeUndefined();

    // 关键：不能把三元表达式内部的 `:` 误拆掉
    expect(items[2].label).toBe('体校生');
    expect(items[2].weightExpr).toBe('@身高 >= 180 ? 5 : 0');

    expect(items[3].label).toBe('天选奇遇');
    expect(items[3].weightExpr).toBe('max(1, @幸运指数 * 1.2)');
  });

  it('往返序列化时保留既有选项的 id、color、jumpToWheelId 与 tags', () => {
    const previous: WheelItem[] = [
      {
        id: 'keep_id_1',
        label: '触发支线',
        weight: 2,
        color: '#8B5CF6',
        jumpToWheelId: 'w_secret_branch',
        tags: ['稀有'],
      },
      {
        id: 'keep_id_2',
        label: '普通',
        weight: 1,
      },
    ];

    const text = serializeItemsToBatchText(previous);
    expect(text).toBe('触发支线 : 2\n普通');

    const parsed = parseBatchTextToItems(text, previous);
    expect(parsed[0]).toMatchObject({
      id: 'keep_id_1',
      label: '触发支线',
      weight: 2,
      color: '#8B5CF6',
      jumpToWheelId: 'w_secret_branch',
      tags: ['稀有'],
    });
  });

  it('generateFormulaFromPreset 生成的公式均可被 ExpressionEvaluator 正确求值', () => {
    const evaluator = new ExpressionEvaluator();
    const scope = {
      variables: { 性别: '女' },
      locals: { x: 165, i: 3, n: 10 },
    };

    const normalFormula = generateFormulaFromPreset(
      { type: 'normal', centerExpr: '@性别 == "女" ? 163 : 175', spread: 8 },
      150,
      195
    );
    const normalVal = evaluator.evaluateNumber(normalFormula, scope, -1);
    expect(normalVal).toBeGreaterThan(0.9);

    const decayFormula = generateFormulaFromPreset(
      { type: 'decay', steepness: 2, direction: 'desc' },
      1,
      10
    );
    const decayVal = evaluator.evaluateNumber(decayFormula, scope, -1);
    expect(decayVal).toBeGreaterThan(0);
    expect(decayVal).toBeLessThan(1);

    const uFormula = generateFormulaFromPreset(
      { type: 'u-shape', steepness: 2 },
      1,
      10
    );
    const uVal = evaluator.evaluateNumber(uFormula, scope, -1);
    expect(uVal).toBeGreaterThan(0.15);
  });

  it('支持「名称=数值」格式设背后数值，并在批量快写往返时无损保留', () => {
    const input = [
      '中等体重=65 : 2',
      '偏轻=45 : @身高 < 165 ? 3 : 1',
      '普通文字 : 1.5',
    ].join('\n');

    const parsed = parseBatchTextToItems(input, [
      {
        id: 'keep_mid',
        label: '中等体重',
        color: '#2F80ED',
        tags: ['体重'],
        jumpToWheelId: 'w_next',
      },
    ]);

    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toMatchObject({
      id: 'keep_mid',
      label: '中等体重',
      value: 65,
      weight: 2,
      color: '#2F80ED',
      tags: ['体重'],
      jumpToWheelId: 'w_next',
    });
    expect(parsed[1]).toMatchObject({
      label: '偏轻',
      value: 45,
      weightExpr: '@身高 < 165 ? 3 : 1',
    });
    expect(parsed[2]).toMatchObject({
      label: '普通文字',
      value: '普通文字',
      weight: 1.5,
    });

    const roundTripText = serializeItemsToBatchText(parsed);
    expect(roundTripText).toBe(
      '中等体重=65 : 2\n偏轻=45 : @身高 < 165 ? 3 : 1\n普通文字 : 1.5'
    );
  });
});
