import type { DistributionType } from '../types';
import type { IDistributionStrategy } from './IDistributionStrategy';
import {
  CustomFormulaStrategy,
  DecayStrategy,
  NormalStrategy,
  UniformStrategy,
  UShapeStrategy,
} from './strategies';

/**
 * 概率分布策略注册表
 * 后续扩展新曲线类型时，调用 `distributionRegistry.register(new MyStrategy())` 即可。
 */
export class DistributionRegistry {
  private strategies = new Map<DistributionType, IDistributionStrategy>();

  constructor() {
    this.register(new UniformStrategy());
    this.register(new NormalStrategy());
    this.register(new DecayStrategy());
    this.register(new UShapeStrategy());
    this.register(new CustomFormulaStrategy());
  }

  register(strategy: IDistributionStrategy): void {
    this.strategies.set(strategy.type, strategy);
  }

  get(type: DistributionType): IDistributionStrategy {
    return this.strategies.get(type) ?? this.strategies.get('uniform')!;
  }

  listAll(): IDistributionStrategy[] {
    return Array.from(this.strategies.values());
  }
}

export const defaultDistributionRegistry = new DistributionRegistry();
