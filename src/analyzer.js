const {
  CITIES,
  CITY_ORDER_INDEX,
  CITY_ALIASES,
  getAttraction,
  getCity,
  cityName,
  extractEntities,
  searchKnowledge,
} = require('./knowledge');
const {
  parseDays,
  detectPreferences,
  choosePresetKey,
  buildPlan,
  planAttractionIds,
} = require('./planner');

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CITY_ALIAS_PATTERN = CITY_ALIASES.slice()
  .sort((a, b) => b.alias.length - a.alias.length)
  .map((entry) => escapeRegExp(entry.alias))
  .join('|');

const ORIGIN_PATTERN = new RegExp(`(?:从)?(${CITY_ALIAS_PATTERN})(?:出发|动身|进|进出)`);
const FROM_TO_PATTERN = new RegExp(`(?:从)?(${CITY_ALIAS_PATTERN})(?:到|去|前往)`);
const END_PATTERN = new RegExp(`(${CITY_ALIAS_PATTERN})(?:出|返程|回程|结束)`);

function normalizeOriginLabel(alias, key) {
  const city = getCity(key);
  const aliasText = String(alias || '');
  if (['平遥', '五台山', '应县', '碛口', '老牛湾'].includes(aliasText)) return aliasText;
  return city?.name || aliasText;
}

function parseOrigin(text) {
  const raw = String(text || '');
  // “从大同、五台山到平遥”是串联线路，不是“五台山出发”。
  // 城市别名前若紧挨着顿号/逗号/“和”，应该继续当作目的地序列。
  const followsListSeparator = (match) => match.index > 0 && /[、，,和与及]/.test(raw[match.index - 1]);
  let match = null;
  const originMatch = raw.match(ORIGIN_PATTERN);
  if (originMatch && !followsListSeparator(originMatch)) match = originMatch;
  if (!match) {
    const fromToMatch = raw.match(FROM_TO_PATTERN);
    if (fromToMatch && !followsListSeparator(fromToMatch)) match = fromToMatch;
  }
  if (!match) return null;
  const alias = match[1];
  const cityMatch = CITY_ALIASES.find((entry) => entry.alias === alias);
  if (!cityMatch) return null;
  return {
    key: cityMatch.key,
    alias,
    label: normalizeOriginLabel(alias, cityMatch.key),
    endIndex: match.index + match[0].length,
  };
}

function parseEnd(text) {
  const match = String(text || '').match(END_PATTERN);
  if (!match) return null;
  const alias = match[1];
  const cityMatch = CITY_ALIASES.find((entry) => entry.alias === alias);
  if (!cityMatch) return null;
  return { key: cityMatch.key, alias, label: normalizeOriginLabel(alias, cityMatch.key) };
}

function parseDayOrdinal(text) {
  const match = String(text || '').match(/第\s*([一二两三四五六七八九十\d]{1,3})\s*天/);
  if (!match) return null;
  const raw = match[1];
  if (/^\d+$/.test(raw)) return Number(raw);
  const planner = require('./planner');
  return planner.parseChineseNumber(raw);
}

function isLikelyFollowup(text) {
  const raw = String(text || '').trim();
  if (!raw) return false;
  if (raw.length <= 24) return true;
  return /门票|开放|预约|几点|值得|怎么样|怎么去|交通|几月|好吃|附近|详细|历史|这里|它|上面|刚才|还有|轻松|太赶|住宿|酒店/.test(raw);
}

function collectCityKeys(entities, explicitSequence) {
  const raw = [];
  for (const city of entities.cities) raw.push({ key: city.key, index: city.index });
  for (const attr of entities.attractions) {
    const item = getAttraction(attr.id);
    if (item) raw.push({ key: item.city, index: attr.index });
  }
  raw.sort((a, b) => a.index - b.index);
  const seen = new Set();
  let unique = [];
  for (const item of raw) {
    if (seen.has(item.key)) continue;
    seen.add(item.key);
    unique.push(item.key);
  }
  if (!explicitSequence) {
    unique.sort((a, b) => (CITY_ORDER_INDEX.get(a) ?? 99) - (CITY_ORDER_INDEX.get(b) ?? 99));
  }
  return unique;
}

function uniqueList(items) {
  return Array.from(new Set((items || []).filter(Boolean)));
}

function defaultPresetDays(prefs) {
  if (prefs.interests.buddhism || prefs.interests.nature || prefs.interests.merchant) return 4;
  return 5;
}

function computeRouteSources(plan) {
  if (!plan) return [];
  const ids = planAttractionIds(plan).filter((id) => getAttraction(id));
  // 知识卡片优先展示分量重的代表景点。
  return ids
    .sort((a, b) => (getAttraction(b)?.weight || 0) - (getAttraction(a)?.weight || 0))
    .slice(0, 6);
}

function sourceIdsForIntent(analysis, session) {
  const intent = analysis.intent;
  switch (intent) {
    case 'route':
      return computeRouteSources(analysis.plan);
    case 'attraction':
      return uniqueList(analysis.attractionIds).filter(getAttraction).slice(0, 3);
    case 'city':
      return uniqueList(
        (analysis.cityKeys || []).flatMap((key) => (getCity(key)?.top || []).slice(0, 4)),
      ).slice(0, 5);
    case 'season':
      if (analysis.attractionIds?.length) return uniqueList(analysis.attractionIds).slice(0, 3);
      return uniqueList(
        (analysis.cityKeys || []).flatMap((key) => (getCity(key)?.top || []).slice(0, 3)),
      ).slice(0, 3);
    case 'transport':
      if (analysis.attractionIds?.length) return uniqueList(analysis.attractionIds).slice(0, 3);
      return uniqueList(
        (analysis.cityKeys || []).flatMap((key) => (getCity(key)?.top || []).slice(0, 2)),
      ).slice(0, 3);
    case 'overview':
      return searchKnowledge(analysis.rawText, { limit: 5 })
        .map((attr) => attr.id)
        .slice(0, 5);
    case 'followup-day': {
      const plan = session?.lastPlan;
      const day = plan?.itinerary?.[(analysis.dayNumber || 1) - 1];
      return uniqueList(day?.attractionIds || []).slice(0, 5);
    }
    case 'plan-practical':
    case 'plan-transport':
    case 'plan-stay':
    case 'plan-refine':
      return uniqueList(session?.lastSources || []).slice(0, 5);
    case 'food':
    case 'budget':
    case 'tips':
    case 'greeting':
    case 'capability':
    case 'general':
    default:
      return [];
  }
}

function buildSessionPatch(analysis, sourceIds, session) {
  const intent = analysis.intent;
  if (
    intent === 'greeting' ||
    intent === 'capability' ||
    intent === 'followup-day' ||
    intent === 'plan-practical' ||
    intent === 'plan-transport' ||
    intent === 'plan-stay' ||
    intent === 'plan-refine'
  ) {
    return {};
  }
  if (intent === 'route' && analysis.plan) {
    return {
      lastIntent: 'route',
      lastPlan: analysis.plan,
      lastSources: sourceIds,
      lastAttractionIds: planAttractionIds(analysis.plan).slice(0, 8),
      lastCityKeys: uniqueList(analysis.plan.itinerary.map((day) => day.cityKey)),
      lastDays: analysis.plan.days,
    };
  }
  if (intent === 'attraction') {
    const attrIds = uniqueList(analysis.attractionIds);
    return {
      lastIntent: 'attraction',
      lastAttractionIds: attrIds,
      lastSources: sourceIds,
      lastCityKeys: uniqueList(attrIds.map((id) => getAttraction(id)?.city)),
    };
  }
  if (intent === 'city') {
    return {
      lastIntent: 'city',
      lastCityKeys: uniqueList(analysis.cityKeys),
      lastSources: sourceIds,
      lastAttractionIds: [],
    };
  }
  if (intent === 'food') {
    return {
      lastIntent: 'food',
      lastCityKeys: uniqueList(analysis.cityKeys),
      lastFoodIds: uniqueList(analysis.foodIds),
      lastSources: sourceIds,
      lastAttractionIds: [],
    };
  }
  if (intent === 'season' || intent === 'transport') {
    if (analysis.attractionIds?.length) {
      return {
        lastIntent: 'attraction',
        lastAttractionIds: uniqueList(analysis.attractionIds),
        lastSources: sourceIds,
        lastCityKeys: uniqueList(analysis.cityKeys),
      };
    }
    return {
      lastIntent: 'city',
      lastCityKeys: uniqueList(analysis.cityKeys),
      lastSources: sourceIds,
      lastAttractionIds: [],
    };
  }
  if (intent === 'overview') {
    return {
      lastIntent: 'overview',
      lastSources: sourceIds,
      lastAttractionIds: [],
    };
  }
  if (intent === 'budget' || intent === 'tips' || intent === 'general') {
    return {
      lastIntent: intent,
      lastCityKeys: uniqueList(analysis.cityKeys),
      lastSources: sourceIds,
      lastAttractionIds: [],
    };
  }
  return {};
}

function finalize(analysis, session) {
  const sources = sourceIdsForIntent(analysis, session);
  const retrieval = (analysis.retrievalIds?.length
    ? analysis.retrievalIds
    : searchKnowledge(analysis.rawText, { limit: 5 }).map((attr) => attr.id)
  ).slice();
  const contextIds = [];
  const push = (id) => {
    if (id && getAttraction(id) && !contextIds.includes(id)) contextIds.push(id);
  };
  for (const id of sources) push(id);
  if (analysis.plan) for (const id of planAttractionIds(analysis.plan)) push(id);
  for (const id of analysis.attractionIds || []) push(id);
  for (const key of analysis.cityKeys || []) {
    for (const id of getCity(key)?.top || []) push(id);
  }
  for (const id of retrieval) push(id);

  analysis.sources = uniqueList(sources);
  analysis.contextIds = contextIds.slice(0, 8);
  analysis.sessionPatch = buildSessionPatch(analysis, analysis.sources, session);
  return analysis;
}

function analyzeQuery(text, options = {}) {
  const rawText = String(text || '').trim();
  const session = options.session || null;
  const voice = Boolean(options.voice);
  const parsedDays = parseDays(rawText);
  const prefs = detectPreferences(rawText);
  const origin = parseOrigin(rawText);
  const entitiesAll = extractEntities(rawText);
  const entities = {
    ...entitiesAll,
    // “从平遥出发”里的“平遥”是出发地，不是要游览的平遥古城。
    attractions: origin
      ? entitiesAll.attractions.filter((attr) => attr.index >= origin.endIndex)
      : entitiesAll.attractions,
  };
  const end = parseEnd(rawText);
  const explicitSequence = /→|->|—>|=>|先去|再去|接着去|然后去|再到|之后去|最后去/.test(rawText);
  const explicitAttrIds = uniqueList(entities.attractions.map((item) => item.id));
  const foodIds = uniqueList(entities.foods.map((item) => item.id));
  const dayOrdinal = parseDayOrdinal(rawText);
  const previousIntent = session?.lastIntent || null;
  const previousCityKeys = session?.lastCityKeys || [];
  const lastPlan = session?.lastPlan || null;

  const greeting = /^(你好|您好|嗨|哈喽|hello|hi|在吗|早上好|上午好|下午好|晚上好)(?:吗|呀|啊)?([\s!！。,.，?？~～]*)$/i.test(rawText);
  const capability = /你能做什么|你会什么|能做什么|能干嘛|有什么功能|怎么使用|你是谁|介绍一下你自己/.test(rawText);
  const foodSignal =
    foodIds.length > 0 ||
    /美食|好吃的|吃什么|碳水|小吃|面食|特色菜|特产|餐馆|馆子|早饭|早餐|夜宵/.test(rawText);
  const seasonSignal =
    /几月|什么季节|什么时间|最佳时间|什么时候去|天气|冷不冷|热不热|冷吗|热吗|凉吗|温度|现在(?:去|来|适合|合适)|这个月|本月|下个月|冬天|夏天|春天|秋天|桃花汛|秋汛|冰瀑|雪景/.test(
      rawText,
    );
  const transportSignal =
    /怎么去|怎么到|怎么走|交通|高铁|火车|飞机|机场|自驾|包车|大巴|班车|坐车|多远|耗时/.test(rawText);
  const budgetSignal = /预算|多少钱|花费|费用|人均|贵不贵|花多少/.test(rawText);
  const tipsSignal = /注意|避坑|预约|准备|带什么|穿什么|第一次去|安全|禁忌|尊重/.test(rawText);
  const durationQuestion = /够吗|够不够|需要多久|玩多久|多长时间|待多久|几个小时/.test(rawText);
  const routeCueStrong =
    /行程|路线|规划|怎么玩|怎么安排|如何安排|怎么排|日游|天游|带父母|亲子|慢一点|轻松|顺序/.test(rawText);
  const pureInfoSignal =
    /门票|开放时间|几点|多少钱|多高|多长|历史|介绍|看点|必看|值得|区别/.test(rawText) || durationQuestion;
  const broadRegionMention = /山西/.test(rawText);
  const overviewSignal =
    broadRegionMention &&
    /好玩|景点|推荐|值得|旅游|有哪些/.test(rawText) &&
    !entities.cities.length &&
    !/注意|避坑|预约|准备|带什么|穿什么|安全|禁忌|尊重/.test(rawText);

  // 目的城市的合并与去重：城市别名 + 景点所属城市。
  const cityKeysFromEntities = collectCityKeys(entities, explicitSequence);
  const attrsInResponse = explicitAttrIds;
  const explicitCityKeys = cityKeysFromEntities;

  const base = {
    rawText,
    voice,
    daysWasSpecified: parsedDays != null,
    days: parsedDays,
    requestedDays: parsedDays,
    prefs,
    origin,
    end,
    originLabel: null,
    cityKeys: explicitCityKeys,
    attractionIds: attrsInResponse,
    foodIds,
    subIntent: {
      compare: /区别|对比|还是|哪个|二选一|比较/.test(rawText),
      highlights: /必看|看点|亮点|细节|看什么|值得看|精华/.test(rawText),
      practical: /门票|开放|时间|预约|多少钱|几点/.test(rawText),
    },
  };

  // 1) 打招呼 / 能力介绍
  if (greeting) {
    return finalize({ ...base, intent: 'greeting', cityKeys: [], attractionIds: [], foodIds: [] }, session);
  }
  if (capability && !parsedDays && !safeAttrs(entities).length && !safeCities(entities).length) {
    return finalize({ ...base, intent: 'capability', cityKeys: [], attractionIds: [] }, session);
  }

  // 2) 只追问“第 N 天”
  if (dayOrdinal && lastPlan && !explicitAttrIds.length && !cityKeysFromEntities.length && parsedDays == null) {
    return finalize(
      {
        ...base,
        intent: 'followup-day',
        dayNumber: dayOrdinal,
        cityKeys: [],
        attractionIds: [],
        planForContext: lastPlan,
      },
      session,
    );
  }

  // 3) 行程之后的交通 / 门票 / 住宿 / 节奏追问
  if (
    previousIntent === 'route' &&
    lastPlan &&
    !explicitAttrIds.length &&
    !cityKeysFromEntities.length &&
    parsedDays == null &&
    !dayOrdinal
  ) {
    if (/门票|预算|花费|多少钱|费用/.test(rawText) && !/住宿|酒店|住哪/.test(rawText)) {
      return finalize({ ...base, intent: 'plan-practical', cityKeys: [], attractionIds: [] }, session);
    }
    if (/交通|怎么去|怎么走|高铁|包车|怎么到/.test(rawText)) {
      return finalize({ ...base, intent: 'plan-transport', cityKeys: [], attractionIds: [] }, session);
    }
    if (/住宿|住哪|酒店|住在/.test(rawText)) {
      return finalize({ ...base, intent: 'plan-stay', cityKeys: [], attractionIds: [] }, session);
    }
    if (/轻松|太赶|紧凑|累|慢一点|慢一些|减少|调整|换一下/.test(rawText)) {
      return finalize({ ...base, intent: 'plan-refine', cityKeys: [], attractionIds: [] }, session);
    }
  }

  // 4) 处理出发地：如果还有别的目的地，把出发地从“目的地列表”里拿掉。
  let localOriginLabel = null;
  let destinationCityKeys = explicitCityKeys.slice();
  if (origin && destinationCityKeys.length) {
    const hasOther = destinationCityKeys.some((key) => key !== origin.key);
    if (hasOther) {
      destinationCityKeys = destinationCityKeys.filter((key) => key !== origin.key);
      localOriginLabel = origin.label;
    }
  } else if (origin && !destinationCityKeys.length) {
    destinationCityKeys = [origin.key];
  }

  // 5) 上下文承接：只在短追问、且没有引入新目的地时使用。
  const hasNewCityOrAttr = explicitCityKeys.length > 0 || explicitAttrIds.length > 0;
  const likelyFollowup =
    isLikelyFollowup(rawText) &&
    !broadRegionMention &&
    !explicitCityKeys.length &&
    !explicitAttrIds.length &&
    parsedDays == null &&
    !origin;
  const contextCityKeys = !hasNewCityOrAttr && previousCityKeys.length && likelyFollowup ? previousCityKeys : [];
  const contextAttrIds =
    !hasNewCityOrAttr &&
    previousCityKeys.length !== 0 &&
    ['attraction', 'season', 'transport'].includes(previousIntent) &&
    likelyFollowup
      ? session?.lastAttractionIds || []
      : [];
  // 景点之后紧跟“门票呢”：上一条没有城市信息也能追。
  const contextAttrIdsLoose =
    !hasNewCityOrAttr &&
    ['attraction', 'season', 'transport'].includes(previousIntent) &&
    likelyFollowup &&
    (session?.lastAttractionIds || []).length
      ? session.lastAttractionIds
      : contextAttrIds;
  const useContextAttrs = contextAttrIdsLoose.length ? contextAttrIdsLoose : contextAttrIds;

  // 6) 路线意图
  const shouldAnswerDirectly =
    parsedDays != null && pureInfoSignal && !routeCueStrong && !prefs.family;
  const shouldRoute =
    !(transportSignal && parsedDays == null && !routeCueStrong) &&
    (parsedDays != null ? !shouldAnswerDirectly : routeCueStrong);

  if (shouldRoute) {
    const routeCityKeys = destinationCityKeys.length ? destinationCityKeys : contextCityKeys;
    const routeAttrIds = explicitAttrIds;
    const assumed = parsedDays == null;
    const onlyCitiesPlan = routeCityKeys.length > 0 || routeAttrIds.length > 0;
    let routeDays = parsedDays;
    if (!onlyCitiesPlan && routeDays == null) routeDays = defaultPresetDays(prefs);

    const plan = buildPlan({
      days: routeDays,
      requestedDays: parsedDays,
      cityKeys: routeCityKeys,
      attractionIds: routeAttrIds,
      prefs,
      originLabel: localOriginLabel,
      explicitSequence,
      assumedDays: assumed,
    });
    if (plan) {
      if (assumed && !plan.warnings.some((w) => w.includes('天数'))) {
        plan.warnings.push(`你没有说天数，我先按 ${plan.days} 天排了一版；可以在这条线上加减。`);
      }
      if (plan.assumedDays == null) plan.assumedDays = assumed;
      const finalCityKeys = uniqueList(plan.itinerary.map((day) => day.cityKey));
      return finalize(
        {
          ...base,
          intent: 'route',
          days: plan.days,
          requestedDays: parsedDays,
          originLabel: localOriginLabel,
          cityKeys: finalCityKeys,
          attractionIds: planAttractionIds(plan),
          plan,
        },
        session,
      );
    }
  }

  // 7) 美食
  if (foodSignal) {
    const focusCities = destinationCityKeys.length ? destinationCityKeys : contextCityKeys;
    return finalize(
      {
        ...base,
        intent: 'food',
        cityKeys: focusCities,
        attractionIds: explicitAttrIds,
        foodIds,
      },
      session,
    );
  }

  // 8) 季节 / 天气
  if (seasonSignal) {
    const focusAttrs = explicitAttrIds.length ? explicitAttrIds : useContextAttrs;
    const focusCities = destinationCityKeys.length
      ? destinationCityKeys
      : contextCityKeys.length
        ? contextCityKeys
        : uniqueList(focusAttrs.map((id) => getAttraction(id)?.city));
    return finalize(
      {
        ...base,
        intent: 'season',
        cityKeys: focusCities,
        attractionIds: focusAttrs,
      },
      session,
    );
  }

  // 9) 交通
  if (transportSignal) {
    const focusAttrs = explicitAttrIds.length ? explicitAttrIds : useContextAttrs;
    const focusCities = destinationCityKeys.length ? destinationCityKeys : contextCityKeys;
    return finalize(
      {
        ...base,
        intent: 'transport',
        cityKeys: focusCities.length ? focusCities : uniqueList(focusAttrs.map((id) => getAttraction(id)?.city)),
        attractionIds: focusAttrs,
        originLabel: localOriginLabel,
      },
      session,
    );
  }

  // 10) 景点问答
  const effectiveAttrs = explicitAttrIds.length ? explicitAttrIds : useContextAttrs;
  if (effectiveAttrs.length) {
    const focusCities = destinationCityKeys.length
      ? destinationCityKeys
      : uniqueList(effectiveAttrs.map((id) => getAttraction(id)?.city));
    return finalize(
      {
        ...base,
        intent: 'attraction',
        cityKeys: focusCities,
        attractionIds: effectiveAttrs,
      },
      session,
    );
  }

  // 11) 预算
  if (budgetSignal) {
    const focusCities = destinationCityKeys.length ? destinationCityKeys : contextCityKeys;
    return finalize(
      {
        ...base,
        intent: 'budget',
        cityKeys: focusCities,
        attractionIds: explicitAttrIds,
      },
      session,
    );
  }

  // 12) 城市概览
  const effectiveCities = destinationCityKeys.length ? destinationCityKeys : contextCityKeys;
  if (effectiveCities.length) {
    return finalize(
      {
        ...base,
        intent: 'city',
        cityKeys: effectiveCities,
        attractionIds: explicitAttrIds,
        originLabel: localOriginLabel,
      },
      session,
    );
  }

  // 13) 全省概览
  if (!tipsSignal && (overviewSignal || (/山西/.test(rawText) && /旅游|景点|好玩|推荐/.test(rawText)))) {
    return finalize(
      {
        ...base,
        intent: 'overview',
        cityKeys: [],
        attractionIds: [],
      },
      session,
    );
  }

  // 14) 实用提醒
  if (tipsSignal) {
    return finalize(
      {
        ...base,
        intent: 'tips',
        cityKeys: destinationCityKeys.length ? destinationCityKeys : contextCityKeys,
        attractionIds: explicitAttrIds,
      },
      session,
    );
  }

  // 15) 兜底
  return finalize(
    {
      ...base,
      intent: 'general',
      cityKeys: destinationCityKeys.length ? destinationCityKeys : contextCityKeys,
      attractionIds: explicitAttrIds,
    },
    session,
  );
}

function safeAttrs(entities) {
  return entities?.attractions || [];
}

function safeCities(entities) {
  return entities?.cities || [];
}

module.exports = {
  analyzeQuery,
  finalize,
  parseOrigin,
  parseEnd,
  parseDayOrdinal,
  isLikelyFollowup,
  collectCityKeys,
  computeRouteSources,
  sourceIdsForIntent,
};
