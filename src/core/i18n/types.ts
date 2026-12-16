/**
 * 多语言（i18n）接口定义
 * 当前先实现纯中文（zh-CN），后续新增英文只需实现此接口并注册即可，无需改动任何界面组件。
 */

export type LocaleCode = 'zh-CN' | 'en-US' | string;

export interface ILocaleDictionary {
  app: {
    title: string;
    subtitle: string;
  };
  stage: {
    spinButton: string;
    spinning: string;
    spinAgain: string;
    nextWheel: string;
    backToList: string;
    resetRound: string;
    emptyWheelTitle: string;
    emptyWheelHint: string;
    linkedBadge: string;
    hiddenCountBadge: string;
    soundOn: string;
    soundOff: string;
    layoutPortrait: string;
    layoutWide: string;
    autoAdvanceOn: string;
    autoAdvanceOff: string;
    editWheel: string;
  };
  history: {
    title: string;
    empty: string;
    clearAll: string;
    clickToJump: string;
    showBar: string;
    hideBar: string;
  };
  list: {
    title: string;
    optionCount: string;
    dynamicOptionCount: string;
    recommendedNext: string;
    spunResultPrefix: string;
    branchTag: string;
    numericTag: string;
    backToWheel: string;
    exportJson: string;
    importJson: string;
    resetPreset: string;
    importSuccess: string;
    importError: string;
    addWheel: string;
    editWheel: string;
    duplicateWheel: string;
    deleteWheel: string;
    deleteConfirm: string;
    moveUp: string;
    moveDown: string;
    cannotDeleteLast: string;
  };
  inspector: {
    title: string;
    close: string;
    formulaHint: string;
    probabilityHeader: string;
    optionHeader: string;
    weightHeader: string;
    hiddenNote: string;
  };
  editor: {
    createTitle: string;
    editTitle: string;
    save: string;
    cancel: string;
    nameLabel: string;
    namePlaceholder: string;
    nameVarHint: string;
    zoneLabel: string;
    zonePlaceholder: string;
    descLabel: string;
    descPlaceholder: string;
    branchOnlyLabel: string;
    modeText: string;
    modeNumeric: string;
    batchMode: string;
    detailMode: string;
    batchPlaceholder: string;
    batchHint: string;
    addItem: string;
    itemLabelPlaceholder: string;
    itemWeightPlaceholder: string;
    jumpNone: string;
    jumpPrefix: string;
    hiddenBadge: string;
    numericStart: string;
    numericEnd: string;
    numericStep: string;
    numericUnit: string;
    dynamicBoundsToggle: string;
    startExprLabel: string;
    endExprLabel: string;
    curveTitle: string;
    curveUniform: string;
    curveNormal: string;
    curveDecay: string;
    curveUShape: string;
    curveCustom: string;
    centerStatic: string;
    centerExpr: string;
    spreadLabel: string;
    steepnessLabel: string;
    decayDesc: string;
    decayAsc: string;
    convertToFormula: string;
    formulaLabel: string;
    formulaPlaceholder: string;
    insertVarTitle: string;
    noUpstreamVars: string;
    previewTitle: string;
    previewSummary: string;
    previewEmpty: string;
    nameRequired: string;
  };
}
