const {
  ATTRACTIONS,
  CITIES,
  FOODS,
  FOOD_BY_ID,
  getAttraction,
  getCity,
  getAttractionsByCity,
  getCityFoods,
  cityName,
} = require('./knowledge');
const { getTransportHint } = require('./planner');

const FALLBACK_TICKET_NOTE = '参考价；出发前以景区官方最新公示为准。';

function formatTicket(attr) {
  if (attr.ticket === 0) {
    if (!attr.ticketNote) return '免费';
    return attr.ticketNote.includes('免费') ? attr.ticketNote : `免费；${attr.ticketNote}`;
  }
  if (attr.ticket == null) return attr.ticketNote || '以景区官方公示为准';
  return `¥${attr.ticket}${attr.ticketNote ? `（${attr.ticketNote}）` : ''}`;
}

function joinSentences(items, limit = 3) {
  return (items || [])
    .filter(Boolean)
    .slice(0, limit)
    .map((item) => String(item).replace(/[。；;\s]+$/g, ''))
    .join('；');
}

function regionPhrase(region) {
  const map = {
    '晋北': '山西北部',
    '晋中': '山西中部',
    '晋南': '山西南部',
    '晋东南': '山西东南部',
    '晋东': '山西东部',
  };
  return map[region] || `山西${region}`;
}

function stripLeadingName(intro, name) {
  if (!intro) return '';
  return intro.startsWith(name) ? `它${intro.slice(name.length)}` : intro;
}

function firstSentence(text) {
  const match = String(text || '').match(/^[^。！？]*[。！？]?/);
  return (match ? match[0] : text).slice(0, 150);
}

function colorOfTags(attr) {
  const wanted = [
    '世界遗产',
    '石窟',
    '古建',
    '晋商',
    '古城',
    '黄河',
    '瀑布',
    '自然',
    '山岳',
    '彩塑',
    '壁画',
    '长城',
    '唐代',
    '辽金',
    '明代',
    '山岳',
    '村落',
    '摄影',
  ];
  const tags = (attr.tags || []).filter((tag) => wanted.includes(tag));
  return Array.from(new Set(tags)).slice(0, 3).join('、');
}

function formatList(items, limit = 3) {
  return (items || []).filter(Boolean).slice(0, limit).join('；');
}

function citiesOfAttrs(ids) {
  return Array.from(new Set((ids || []).map((id) => getAttraction(id)?.city).filter(Boolean)));
}

function attrSourceLine(attr) {
  return `参考门票：${formatTicket(attr)}。建议停留：${attr.duration}。开放时间：${attr.hours}。`;
}

function seasonsFor(text) {
  const raw = String(text || '');
  const found = [];
  if (/春|3月|4月|5月/.test(raw)) found.push('春');
  if (/夏|6月|7月|8月/.test(raw)) found.push('夏');
  if (/秋|9月|10月|11月/.test(raw)) found.push('秋');
  if (/冬|12月|1月|2月/.test(raw)) found.push('冬');
  return found;
}

// ── 各类意图的回答 ────────────────────────────────────────────────────────

function answerGreeting() {
  return [
    '你好，我是**晋游记**，一个专做山西旅行的向导。',
    '',
    '可以问我这些：',
    '- 某个景点值不值得去、看什么、门票和开放时间',
    '- 有几天、想看什么，让我排一条不赶路的路线',
    '- 山西各地有什么好吃的，什么季节来最好',
    '',
    '也可以点下方的麦克风直接说，我会边说边分析，答案会边生成边朗读。',
  ].join('\n');
}

function answerCapability() {
  return [
    '我是**晋游记**，目前能做四件事：',
    '',
    `- **景点问答**：内置 ${ATTRACTIONS.length} 处山西核心人文与自然景点，覆盖门票、时长、开放时间、看点和避坑提醒。`,
    '- **路线规划**：按天数、同行人和兴趣，把城市与景点排成少折返的逐日路线，细化到每天几点去哪、住哪里。',
    '- **吃住行建议**：面食地图、城市怎么玩、高铁/包车与预约提醒。',
    '- **语音对话**：点麦克风说话，实时转写；回答会流式生成并逐句朗读，也可以随时打断。',
    '',
    '当前预览先用内置知识库和规则引擎回答；后端接入厂商 API 后，开放式的追问会更强。',
  ].join('\n');
}

function answerRoute(analysis) {
  const plan = analysis.plan;
  if (!plan) return answerGeneral(analysis);
  const lines = [];
  const warnings = plan.warnings || [];
  if (warnings.length) {
    for (const warning of warnings.slice(0, 2)) lines.push(warning);
    lines.push('');
  }
  lines.push(`给你排了一条 **${plan.title}**，路线是：**${plan.routeLine}**。`);
  if (plan.originLabel) lines.push(`你是从 **${plan.originLabel}** 出发的，第一天的时间按抵达后衔接来排。`);
  lines.push(plan.subtitle || '');
  lines.push('');
  for (const day of plan.itinerary) {
    const highlights = daySpotHighlights(day);
    lines.push(
      `- **D${day.day} ${day.city}｜${day.title}**${highlights.length ? `：${highlights.join(' → ')}` : ''}`,
    );
  }
  lines.push('');
  const notes = routeReminders(plan);
  if (notes.length) {
    lines.push('需要特别留意：');
    for (const note of notes) lines.push(`- ${note}`);
    lines.push('');
  }
  lines.push('逐日的时间、住宿和转场都放在行程卡里，点 D1–Dn 可以切换。');
  if (plan.flexDays > 0) {
    lines.push('多出来的机动日不用硬塞景点，正好用来补漏或休息。');
  }
  lines.push('门票和开放时间会调整，出发前以景区官方最新公示为准。');
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function daySpotHighlights(day) {
  const skip = /出发|午餐|晚餐|返程|返回|休息|自由|抵达|酒店|睡到|夜逛|回古城|回市区|回台怀|前往|转场|返程|收尾/;
  const picks = [];
  for (const item of day.schedule || []) {
    if (!skip.test(item.title) && !picks.includes(item.title)) picks.push(item.title);
    if (picks.length >= 3) break;
  }
  if (picks.length) return picks;
  return (day.attractionIds || []).map((id) => getAttraction(id)?.name).filter(Boolean).slice(0, 2);
}

function routeReminders(plan) {
  const ids = new Set((plan.itinerary || []).flatMap((day) => day.attractionIds || []));
  const notes = [];
  if (ids.has('hanging_temple')) notes.push('悬空寺登临需另购票，恐高或遇大风、雨雪可以只远观。');
  if (ids.has('wutaishan')) notes.push('五台山进山、车辆预约和寺庙小门票政策会调整，台怀镇早晚很凉。');
  if (ids.has('hukou_waterfall')) notes.push('壶口瀑布水量看季节，水雾会打湿衣服和手机。');
  if (ids.has('pingyao')) notes.push('平遥古城进城免费，景点通票通常多日有效；《又见平遥》需单独购票。');
  if (ids.has('xiaoxitian')) notes.push('小西天等文保单位可能限流或分批入殿，殿内遵守禁拍、禁触摸规定。');
  if (
    plan.originLabel &&
    !plan.itinerary.some((day) => day.city === plan.originLabel || day.cityKey === plan.originLabel)
  ) {
    notes.push(`这版没有给出发地 ${plan.originLabel} 留游览时间；想顺路逛，补一天会更从容。`);
  }
  if (!notes.length) notes.push('把最想细看的点放在上午，下午留一点机动，整体会更舒服。');
  return notes.slice(0, 2);
}

function answerFollowupDay(analysis, session) {
  const plan = session?.lastPlan;
  if (!plan) return answerGeneral(analysis);
  const n = analysis.dayNumber;
  if (!n || n < 1 || n > plan.days) {
    return `这版「${plan.name}」一共只有 **${plan.days} 天（D1–D${plan.days}）**，没有 D${n || '?'}。\n\n如果说的是“加一天”，可以直接告诉我“在第 ${plan.days} 天后再加一天”，我再帮你把新增的一天排进去。`;
  }
  const day = plan.itinerary[n - 1];
  const lines = [];
  lines.push(`**D${day.day}｜${day.title}**（${day.city}）`);
  lines.push('');
  if (day.arrival) lines.push(`交通：${day.arrival}`);
  if (day.arrival) lines.push('');
  for (const item of day.schedule) {
    const meta = [item.duration, item.note].filter(Boolean).join(' · ');
    lines.push(`- **${item.time}** ${item.title}${meta ? `——${meta}` : ''}`);
  }
  lines.push('');
  if (day.stay) lines.push(`住宿：${day.stay}`);
  if (day.tips?.length) lines.push(`小提醒：${joinSentences(day.tips, 2)}。`);
  if (day.flex) lines.push('这一天是机动日，可以把前几天没看够的点挪回来，或直接休息。');
  return lines.join('\n').trim();
}

function answerPlanPractical(analysis, session) {
  const plan = session?.lastPlan;
  if (!plan) return answerGeneral(analysis);
  const lines = [];
  lines.push(`「${plan.title}」按 **${plan.days} 天** 算，费用大致是这样：`);
  lines.push('');
  lines.push(`- 首道门票参考合计：**${plan.budget.tickets}**`);
  lines.push(`- 餐饮+住宿+市内短途估算：**${plan.budget.total}**`);
  lines.push(`- ${plan.budget.note}`);
  lines.push('');
  lines.push('预约和闭馆是最容易打乱节奏的部分：');
  for (const note of plan.notes.slice(2, 5)) {
    if (/预约|闭馆|限流|购票|门票/.test(note)) lines.push(`- ${note}`);
  }
  lines.push('如果愿意告诉我预算范围，我可以再帮你判断该把住宿放在古城/景区内，还是住市区。');
  return lines.join('\n');
}

function answerPlanTransport(analysis, session) {
  const plan = session?.lastPlan;
  if (!plan) return answerGeneral(analysis);
  const lines = [`这版「${plan.title}」的城际交通可以这样安排：`, ''];
  if (plan.transport.length) {
    for (const leg of plan.transport) lines.push(`- ${leg}`);
  } else {
    lines.push(`- 这条线以 ${plan.startCity || '同一座城市'} 为基地，市内步行/打车为主，景区之间按需包车。`);
  }
  lines.push('');
  if (plan.originLabel) lines.push(`你是从 **${plan.originLabel}** 出发，第一段交通可以选早班车，给下午留出游览时间。`);
  lines.push('车次、包车价格与路况都会变，出发前用 12306 和导航再核对一次。');
  return lines.join('\n');
}

function answerPlanStay(analysis, session) {
  const plan = session?.lastPlan;
  if (!plan) return answerGeneral(analysis);
  const groups = [];
  for (const day of plan.itinerary) {
    const stay = day.stay || `${day.city}市区`;
    const last = groups[groups.length - 1];
    if (last && last.stay === stay) last.end = day.day;
    else groups.push({ start: day.day, end: day.day, stay });
  }
  const lines = [`这版「${plan.title}」可以这样落脚：`, ''];
  for (const group of groups) {
    lines.push(
      `- D${group.start}${group.start !== group.end ? `–${group.end}` : ''}：**${group.stay}**`,
    );
  }
  lines.push('');
  lines.push('平遥古城内、五台山台怀镇和壶口/吉县一带的住宿旺季涨幅明显，最好提前订；带大件行李时，古城内步行距离要提前问清楚。');
  return lines.join('\n');
}

function answerPlanRefine(analysis, session) {
  const plan = session?.lastPlan;
  if (!plan) return answerGeneral(analysis);
  const skip = /出发|午餐|晚餐|返程|返回|休息|自由|抵达|酒店|睡到|夜逛|回古城|回市区|回台怀|前往|转场|收尾/;
  const ranked = plan.itinerary
    .filter((day) => !day.flex)
    .map((day) => ({
      day,
      spots: (day.schedule || []).filter((item) => !skip.test(item.title)).map((item) => item.title),
    }))
    .filter((item) => item.spots.length)
    .sort((a, b) => b.spots.length - a.spots.length);
  const heavy = ranked.slice(0, 2);
  const lines = [`可以。这版「${plan.title}」的最重两天是：`, ''];
  for (const item of heavy) {
    const spots = item.spots;
    lines.push(
      `- **D${item.day.day} ${item.day.title}**：${spots.slice(0, 2).join('、')}${spots.length > 2 ? '等' : ''}都在一天里。`,
    );
  }
  lines.push('');
  lines.push('我会优先这样减负：');
  for (const item of heavy) {
    const spots = item.spots;
    const first = spots[0];
    const last = spots[spots.length - 1];
    if (first && last && first !== last) {
      lines.push(`- D${item.day.day}：保留 ${first}，把 ${last} 视体力删去或挪到机动日。`);
    } else if (first) {
      lines.push(`- D${item.day.day}：保留 ${first}，下午留空休息。`);
    }
  }
  if (plan.flexDays > 0) lines.push(`- 你已经有 ${plan.flexDays} 天机动日，可以直接把最累那天的一个点挪过去。`);
  else lines.push('- 如果你能多留一天，我可以把其中一天改成机动日，整条线会松很多。');
  lines.push('');
  lines.push('如果这就是你想要的方向，直接说“按轻松版重排”，我会重新排一条并更新行程卡。');
  return lines.join('\n');
}

function answerAttraction(analysis) {
  const attrs = (analysis.attractionIds || []).map(getAttraction).filter(Boolean).slice(0, 3);
  if (!attrs.length) return answerGeneral(analysis);
  if (attrs.length === 1) return answerSingleAttraction(attrs[0], analysis);
  return answerMultipleAttractions(attrs, analysis);
}

function answerSingleAttraction(attr, analysis) {
  const practical = analysis.subIntent?.practical;
  const highlightsWanted = analysis.subIntent?.highlights;
  const durationQuestion = /够吗|够不够|需要多久|玩多久|多长时间|待多久|几个小时/.test(analysis.rawText || '');
  const compact = practical && !highlightsWanted && !/介绍|历史|看什么/.test(analysis.rawText || '');
  const lines = [];
  if (durationQuestion) {
    lines.push(`如果只算核心游览，**${attr.duration}** 是更舒服的节奏；把往返车程算上，通常要按半天到一天来安排。`);
    lines.push('');
  }
  if (compact) {
    lines.push(`**${attr.name}**的实用信息：`);
    lines.push('');
  } else {
    lines.push(`**${attr.name}**在${attr.district}。${stripLeadingName(attr.intro, attr.name)}`);
    lines.push('');
    if (attr.highlights?.length) {
      lines.push('### 最值得看');
      for (const highlight of attr.highlights.slice(0, 4)) lines.push(`- ${highlight}`);
      lines.push('');
    }
  }
  if (!compact) {
    lines.push('### 实用信息');
    lines.push(`- **门票**：${formatTicket(attr)}`);
    lines.push(`- **建议停留**：${attr.duration}`);
    lines.push(`- **开放时间**：${attr.hours}`);
    lines.push(`- **最佳时段**：${attr.bestTime}`);
    lines.push('');
    if (attr.tips?.length) {
      lines.push('### 小提醒');
      for (const tip of attr.tips.slice(0, 3)) lines.push(`- ${tip}`);
      lines.push('');
    }
  } else {
    lines.push(`- **门票**：${formatTicket(attr)}`);
    lines.push(`- **开放时间**：${attr.hours}`);
    lines.push(`- **建议停留**：${attr.duration}`);
    lines.push(`- **最佳时段**：${attr.bestTime}`);
    lines.push(`- **位置**：${attr.district}`);
    lines.push('');
    if (attr.tips?.length) {
      lines.push(`提醒：${joinSentences(attr.tips, 2)}。`);
      lines.push('');
    }
  }
  lines.push('门票与开放时间可能调整，出发前请再看一眼景区官方最新公告。');
  return lines.join('\n').trim();
}

function answerMultipleAttractions(attrs, analysis) {
  const lines = [];
  if (analysis.subIntent?.compare) {
    const one = attrs[0];
    const two = attrs[1];
    lines.push(`如果只能二选一，我会先看你想体验什么：**${one.name}**偏向${(one.tags || []).slice(0, 2).join('、')}，**${two.name}**偏向${(two.tags || []).slice(0, 2).join('、')}。`);
    lines.push('');
  } else {
    lines.push(`这几处可以放在一起看，我先给你各自的重点：`);
    lines.push('');
  }
  attrs.forEach((attr) => {
    lines.push(`### ${attr.name}（${cityName(attr.city)}）`);
    lines.push(firstSentence(stripLeadingName(attr.intro, attr.name)));
    lines.push('');
    if (attr.highlights?.length) {
      lines.push('看点：' + joinSentences(attr.highlights, 2) + '。');
      lines.push('');
    }
    lines.push(
      `门票：${formatTicket(attr)}；建议停留：${attr.duration}；最佳时段：${attr.bestTime}。`,
    );
    lines.push('');
  });
  if (analysis.subIntent?.compare) {
    lines.push('两个都是山西很有分量的点位，不太存在“哪个更值得”的绝对答案；按你更在意的体验选，或者看路线怎么顺。');
  }
  return lines.join('\n').trim();
}

function answerCity(analysis) {
  const keys = Array.from(new Set(analysis.cityKeys || [])).filter(getCity);
  if (!keys.length) return answerOverview(analysis);
  if (keys.length === 1) return answerSingleCity(keys[0]);
  return answerMultipleCities(keys, analysis);
}

function answerSingleCity(key) {
  const city = getCity(key);
  const allAttractions = getAttractionsByCity(key);
  const attractions = allAttractions.slice(0, 5);
  const foods = getCityFoods(key).slice(0, 4);
  const lines = [];
  lines.push(`**${city.name}**位于${regionPhrase(city.region)}，${city.tagline}。${city.blurb}`);
  lines.push('');
  lines.push('### 先看这几处');
  for (const attr of attractions.slice(0, 4)) {
    const highlight = attr.highlights?.[0] || firstSentence(attr.intro);
    lines.push(`- **${attr.name}**：${highlight}（${attr.duration}，${formatTicket(attr)}）`);
  }
  if (allAttractions.length > 4) {
    lines.push(`- 另外还有 ${allAttractions.slice(4, 9).map((item) => item.name).join('、')} 等，可以按兴趣加。`);
  }
  lines.push('');
  lines.push('### 留几天');
  const topNames = (city.top || []).map((id) => getAttraction(id)?.name).filter(Boolean);
  lines.push(
    `建议至少留 **${city.idealDays} 天**。时间紧的话，先保住 ${topNames.slice(0, 2).join(' 和 ')}${topNames.length > 2 ? `，多一天再加 ${topNames[2]}` : ''}。`,
  );
  lines.push('');
  lines.push('### 怎么到、吃什么');
  lines.push(`- 交通：${city.rail} ${city.airport ? `航空可到${city.airport}。` : ''}`);
  if (foods.length) {
    lines.push(`- 吃饭：${foods.map((food) => `**${food.name}**`).join('、')}都值得试。先从 **${foods[0].name}** 开始：${foods[0].desc}`);
  }
  if (city.extraSights?.length) {
    lines.push(`- 还可加：${city.extraSights.slice(0, 3).join('、')}（适合已经看过主线的人）。`);
  }
  lines.push('');
  lines.push('门票和开放时间会调整，出发前以景区官方最新公示为准。');
  return lines.join('\n').trim();
}

function answerMultipleCities(keys, analysis) {
  const lines = [];
  const cities = keys.map(getCity).filter(Boolean);
  lines.push(`这几座城市的气质不一样，我先按“最值得看什么”来比较：`);
  lines.push('');
  for (const city of cities) {
    const attractions = getAttractionsByCity(city.key).slice(0, 3);
    const foods = getCityFoods(city.key).slice(0, 2);
    lines.push(`### ${city.name}`);
    lines.push(city.blurb);
    lines.push(
      `先看：${attractions.map((attr) => `**${attr.name}**`).join('、')}。建议留 ${city.idealDays} 天。`,
    );
    if (foods.length) lines.push(`吃：${foods.map((food) => food.name).join('、')}。`);
    lines.push('');
  }
  if (analysis.subIntent?.compare) {
    lines.push('如果你在纠结：想看古建和石窟优先晋北的大同/忻州；想看晋商古城选晋中；想看黄河和壁画选临汾/运城；想走太行山水选长治/晋城。');
  }
  lines.push('');
  lines.push('如果告诉我你的天数和同行人，我可以把选择变成一条具体的路线。');
  return lines.join('\n').trim();
}

function answerFood(analysis) {
  const specific = (analysis.foodIds || []).map((id) => FOOD_BY_ID.get(id)).filter(Boolean);
  if (specific.length) {
    return makeSpecificFoodAnswer(specific);
  }
  const cityKeys = Array.from(new Set(analysis.cityKeys || [])).filter(getCity);
  if (cityKeys.length) {
    return makeCityFoodAnswer(cityKeys);
  }
  return makeGeneralFoodAnswer(analysis.rawText);
}

function makeSpecificFoodAnswer(foods) {
  const lines = [`说到 **${foods.map((food) => food.name).join('、')}**，山西的吃法可以这样记：`, ''];
  for (const food of foods.slice(0, 4)) {
    lines.push(`- **${food.name}**（${food.cities.map(cityName).join(' / ')}）：${food.desc} 吃法：${food.tip}`);
  }
  lines.push('');
  lines.push('山西面食分量通常不小，第一次可以两个人分一碗面、再加一份小吃和一碗汤。');
  return lines.join('\n');
}

function makeCityFoodAnswer(cityKeys) {
  const lines = [];
  for (const key of cityKeys.slice(0, 3)) {
    const city = getCity(key);
    const foods = getCityFoods(key).slice(0, 6);
    lines.push(`**${city.name}的胃口**`);
    for (const food of foods) {
      lines.push(`- **${food.name}**：${food.desc}`);
    }
    lines.push('');
  }
  if (cityKeys.length === 1) {
    lines.push('如果只来得及吃一顿，优先把当地最有代表性的面/肉点两样，再加一份小吃。');
  }
  return lines.join('\n').trim();
}

function makeGeneralFoodAnswer(rawText) {
  const lines = ['山西的“碳水地图”，先按四类吃会更清楚：', ''];
  const groups = [
    {
      title: '面',
      ids: ['knife_noodles', 'oat_rolls', 'linfen_beef_meatball_noodles', 'changzi_pancake'],
    },
    {
      title: '硬菜与小吃',
      ids: ['datong_hotpot', 'guoyourou', 'pingyao_beef', 'hunyuan_jelly', 'wantuo', 'jiezhou_mutton_soup'],
    },
    {
      title: '汤与早餐',
      ids: ['tounao', 'lamb_offal'],
    },
    {
      title: '甜口和伴手礼',
      ids: ['taigu_pastry', 'wenxi_cake', 'millet_cake', 'mature_vinegar'],
    },
  ];
  for (const group of groups) {
    lines.push(`### ${group.title}`);
    for (const id of group.ids) {
      const food = FOOD_BY_ID.get(id);
      if (!food) continue;
      const cities = food.cities.map(cityName).join(' / ');
      lines.push(`- **${food.name}**（${cities}）：${firstSentence(food.desc)}`);
    }
    lines.push('');
  }
  lines.push('如果只挑五样，我会先选：**刀削面、莜面栲栳栳、平遥牛肉、碗托、大同铜火锅**。');
  lines.push('山西菜普遍讲究醋香而不是单纯咸辣，怕辣可以放心；吃面加一勺老陈醋，味道会更像本地。');
  if (/碳水|面食/.test(rawText)) lines.push('面的种类太多，别想着一次打卡完，按城市一路吃更舒服。');
  return lines.join('\n').trim();
}

function answerSeason(analysis) {
  const attrs = (analysis.attractionIds || []).map(getAttraction).filter(Boolean).slice(0, 2);
  const keys = Array.from(new Set(analysis.cityKeys || [])).filter(getCity);
  const lines = [];

  if (!attrs.length) {
    lines.push('山西南北跨度大，**最舒服的旅行窗口是 4–6 月和 9–10 月**。');
    lines.push('');
    lines.push('- **春（4–5 月）**：风大、温差大；壶口开始进入桃花汛，五台山和大同仍然偏冷。');
    lines.push('- **夏（6–8 月）**：晋北（大同、五台山、芦芽山）适合避暑；晋南较热，壶口水量大但闷热。');
    lines.push('- **秋（9–10 月）**：整体最好，太行山、大同和晋南都舒服，壶口有秋汛。');
    lines.push('- **冬（12–2 月）**：人少、古建有另一种安静；五台山极冷，山区可能封路，壶口看冰瀑要看年份和天气。');
    lines.push('');
    if (keys.length) {
      const city = keys[0];
      lines.push(
        `${city.name}在晋${city.region.replace('晋', '')}，${city.region === '晋北' ? '夏季更凉爽，冬天风大更冷' : city.region === '晋南' ? '夏季偏热，春秋更舒服' : '春秋两季最均衡'}。`,
      );
      lines.push('');
    }
    lines.push('避开五一、十一和暑期周末，体验会明显好一截；云冈、悬空寺、五台山、小西天等热门点要提前看预约规则。');
  } else {
    for (const attr of attrs) {
      lines.push(`**${attr.name}**最值得看的窗口是：**${attr.bestTime}**。`);
      lines.push('');
      lines.push(seasonNote(attr));
      lines.push('');
      lines.push(`参考门票 ${formatTicket(attr)}，建议停留 ${attr.duration}。`);
      if (attrs.length > 1) lines.push('');
    }
    if (attrs.length === 1) {
      lines.push('如果你有具体出行月份，我也可以按那个时间再帮你判断一次。');
    }
  }
  return lines.join('\n').trim();
}

function seasonNote(attr) {
  switch (attr.id) {
    case 'hukou_waterfall':
      return '4–5 月是桃花汛，9–10 月是秋汛，水量大时最震撼；冬季可能结冰瀑，但开放受天气影响。夏季水大且闷热，水雾也更大。';
    case 'wutaishan':
      return '6–9 月最适合避暑和朝台，但早晚仍冷；冬季人少，却可能遇到道路结冰和极端低温，朝台更要看天气。';
    case 'pingyao':
      return '4–6 月和 9–10 月最舒服；五一、十一和暑期主街非常拥挤，住古城内可以避开白天团客。';
    case 'yungang':
      return '5–10 月体感最好；夏季上午先看石窟再回城，冬季游客少、光线也硬，但注意防风。';
    default:
      return `早晚温差和户外风感比市区更明显，按“${attr.bestTime}”来准备衣服；门票和开放时间以官方最新为准。`;
  }
}

function transportLabel(key, analysis) {
  if (key === 'jinzhong') return '平遥';
  if (key === 'xinzhou') {
    return (analysis.attractionIds || []).includes('wutaishan') ? '五台山' : '忻州';
  }
  if (key === 'shuozhou') return '应县';
  if (key === 'lvliang') return '碛口';
  return cityName(key);
}

function answerTransport(analysis) {
  const attrs = (analysis.attractionIds || []).map(getAttraction).filter(Boolean).slice(0, 2);
  const keys = Array.from(new Set(analysis.cityKeys || [])).filter(getCity);
  const origin = analysis.originLabel || null;
  const lines = [];

  if (origin && keys.length) {
    const pairs = [];
    let previous = origin;
    for (const key of keys) {
      const label = transportLabel(key, analysis);
      pairs.push({ from: previous, to: label, key });
      previous = label;
    }
    lines.push(`可以按这样走：`);
    lines.push('');
    for (const pair of pairs) {
      const hint =
        getTransportHint(pair.from, pair.to) ||
        getTransportHint(pair.from, cityName(pair.key)) ||
        (pair.from
          ? `${pair.from} → ${pair.to}：建议以导航/12306 为准，给转场留出半天余量。`
          : `${pair.to}：市内交通以打车/步行串联为主。`);
      lines.push(`- ${hint}`);
    }
    lines.push('');
    const city = getCity(keys[keys.length - 1]);
    if (city) lines.push(`${city.name}的到达信息：${city.rail}${city.airport ? ` 航空可到${city.airport}。` : ''}`);
    if (attrs[0]) lines.push(`${attrs[0].name}在${attrs[0].district}，到市区后还需按导航预留最后一段。`);
    lines.push('');
    lines.push('城际车次和包车价格会变，出发前用 12306 和导航再核对一次。');
    return lines.join('\n').trim();
  }

  if (keys.length >= 2) {
    const from = transportLabel(keys[0], analysis);
    const to = transportLabel(keys[keys.length - 1], analysis);
    const hint = getTransportHint(from, to);
    lines.push(hint || `从 ${from} 到 ${to}，建议用导航/12306 查当天车次，并给转场留出半天余量。`);
    lines.push('');
    for (const key of keys.slice(1)) {
      const city = getCity(key);
      if (city) lines.push(`- ${city.name}：${city.rail}${city.airport ? ` 航空可到${city.airport}。` : ''}`);
    }
    lines.push('');
    lines.push('如果安排在同一天，优先选早班车；带大件行李时，古城内步行距离要提前确认。');
    return lines.join('\n').trim();
  }

  if (keys.length === 1) {
    const city = getCity(keys[0]);
    lines.push(`去 **${city.name}**，先看这几种方式：`);
    lines.push('');
    lines.push(`- 铁路：${city.rail}`);
    lines.push(`- 航空：${city.airport || '可经太原/附近机场中转'}。`);
    if (attrs[0]) {
      lines.push(`- ${attrs[0].name}在${attrs[0].district}，景区之间往往需要包车或打车，按导航预留时间。`);
      const extra = attrs[0].tips?.find((tip) => /车|自驾|包车|景区/.test(tip));
      if (extra) lines.push(`- ${extra}`);
    }
    lines.push('');
    lines.push('如果是从太原出发，优先比较“高铁到最近城市+包车”和“直接包车”两种方案，人少时高铁+打车通常更省。');
    return lines.join('\n').trim();
  }

  lines.push('山西的交通骨架是“太原枢纽 + 大西高铁 + 郑太高铁”：');
  lines.push('');
  lines.push('- **大西高铁**：大同—太原—平遥—临汾—运城，是晋北到晋南的主轴。');
  lines.push('- **郑太高铁**：太原—长治—晋城，方便去太行山和晋东南古建。');
  lines.push('- **石太客专**：太原—阳泉，去娘子关方便。');
  lines.push('- **需要包车的地方**：五台山台怀镇、悬空寺、壶口瀑布、碛口、芦芽山、太行山各峡谷。');
  lines.push('');
  lines.push('太原武宿机场、大同云冈机场、运城盐湖机场是主要航空入口；五台山、临汾、长治也有机场，但班次相对少。');
  return lines.join('\n').trim();
}

function answerBudget(analysis) {
  const days = Number(analysis.days || analysis.requestedDays) || 5;
  const nights = Math.max(0, days - 1);
  const low = nights * 150 + days * 100 + days * 100 + days * 50;
  const high = nights * 300 + days * 200 + days * 250 + days * 100;
  const lines = [];
  lines.push(`按 **${days} 天${nights ? ` ${nights} 晚` : ''}**、舒适型自由行粗算，人均约 **¥${low.toLocaleString('zh-CN')}–${high.toLocaleString('zh-CN')}**（不含往返山西的大交通和长距离包车）。`);
  lines.push('');
  lines.push('拆开看：');
  lines.push(`- **住宿**：约 ¥${(nights * 150).toLocaleString('zh-CN')}–${(nights * 300).toLocaleString('zh-CN')}（按双人分摊、舒适型酒店/民宿）`);
  lines.push(`- **餐饮**：约 ¥${(days * 100).toLocaleString('zh-CN')}–${(days * 200).toLocaleString('zh-CN')}`);
  lines.push(`- **门票**：约 ¥${(days * 100).toLocaleString('zh-CN')}–${(days * 250).toLocaleString('zh-CN')}（按每天 1–2 个主要景点）`);
  lines.push(`- **市内/短途交通**：约 ¥${(days * 50).toLocaleString('zh-CN')}–${(days * 100).toLocaleString('zh-CN')}`);
  lines.push('');
  lines.push('如果主要停在大同、临汾、运城，住宿和餐饮会更友好；五台山台怀镇、平遥古城内和节假日会明显上浮，长距离包车是最大变量。');
  lines.push('门票方面，云冈、悬空寺、五台山、壶口、皇城相府这类点会占掉较多预算；行程里如果有悬空寺，登临票要单独算。');
  if (analysis.cityKeys?.length) {
    lines.push(`你要去的 **${analysis.cityKeys.map(cityName).join('、')}**，可以把预算的大头放在住宿位置上，而不是多刷几个景点。`);
  }
  return lines.join('\n');
}

function answerTips(analysis) {
  const lines = ['第一次去山西，我会把注意力放在这几件事上：', ''];
  if (analysis.prefs?.family) {
    lines.push('- **带父母/孩子**：每天只排一个重头景点，悬空寺登临、恒山、黛螺顶和绵山台阶按体力取舍；中午留出回酒店休息的时间。');
  }
  lines.push('- **预约与闭馆**：山西博物院等博物馆通常周一闭馆；云冈石窟、悬空寺、五台山、小西天、壶口瀑布的预约/限流政策会调整，出发前看官方公众号或预约平台。');
  lines.push('- **古建礼仪**：殿内不要用闪光灯，很多壁画、彩塑禁止拍照；不要触摸雕塑、壁画和木构，这是底线。');
  lines.push('- **交通**：城市之间优先高铁，景区之间优先“高铁到最近城市+包车”；五台山、壶口、碛口、太行山峡谷不适合硬挤公交。');
  lines.push('- **天气与穿着**：山西早晚温差大，晋北夏季也凉；壶口水雾大、古建台阶多，带防滑鞋、防晒和一件薄外套。');
  lines.push('- **吃**：面食分量大，第一次点单可以先少点；不吃辣提前说，醋可以大胆加。');
  lines.push('');
  lines.push(
    analysis.prefs?.relaxed
      ? '你提到想慢一点，那就把每天的核心景点控制在 1–2 个，留一晚给古城的夜色，比多刷一个点更值。'
      : '山西最怕“一天跑很多点”：古建和壁画需要慢看，路上还要留时间，行程宁少勿多。',
  );
  lines.push('');
  lines.push('需要的话，我可以直接按你的天数排一条路线。');
  return lines.join('\n');
}

function answerOverview(analysis) {
  const lines = [];
  lines.push('第一次来山西，可以先把表里山河拆成四条线：');
  lines.push('');
  lines.push('- **晋北古建线（大同、朔州、忻州）**：云冈石窟、悬空寺、应县木塔、五台山、雁门关；适合第一次来、喜欢石窟和古建的人。');
  lines.push('- **晋中晋商线（太原、晋中、吕梁、阳泉）**：晋祠、山西博物院、平遥古城、乔家/王家大院、碛口古镇；适合慢游和看大院。');
  lines.push('- **晋南黄河线（临汾、运城）**：壶口瀑布、洪洞大槐树、小西天、关帝庙、永乐宫、鹳雀楼；适合把黄河、壁画和寻根放在一起。');
  lines.push('- **晋东南太行线（长治、晋城）**：八泉峡、通天峡、皇城相府、王莽岭、湘峪古堡；自然和古堡各占一半。');
  lines.push('');
  lines.push('怎么选：');
  lines.push('- 只有 **5 天**：优先“大同—五台山—太原—平遥”，或“太原—平遥—壶口—运城”。');
  lines.push('- **7–9 天**：可以一路从晋北走到晋南，把云冈、五台山、平遥、壶口和运城串起来。');
  lines.push('- 喜欢小众一点：把时间给晋东南（长治、晋城）或吕梁碛口，游客会少很多。');
  lines.push('');
  lines.push(
    `我现在内置了 ${ATTRACTIONS.length} 处核心景点和 11 个地市的知识。告诉我你有几天、从哪出发、想看什么，我可以直接排成路线。`,
  );
  return lines.join('\n');
}

function answerGeneral(analysis) {
  const raw = String(analysis.rawText || '');
  if (/谢谢|感谢|辛苦/.test(raw)) {
    return '不客气。山西的路慢慢走，有需要随时叫我。';
  }
  if (/再见|拜拜|回头聊/.test(raw)) {
    return '再见，祝你一路有风景，也有好胃口。';
  }
  if (/山西/.test(raw) && /玩|旅游|走|去/.test(raw)) {
    return answerOverview(analysis);
  }
  return [
    '我在，不过这个问题我还需要一点信息才能答准。',
    '',
    '你可以直接说：',
    '- “大同+平遥 5 天，带父母”',
    '- “云冈石窟门票和开放时间”',
    '- “壶口瀑布几月去最好”',
    '- “山西有什么好吃的”',
    '',
    '如果你的问题不在山西旅行范围内，也可以先告诉我，我会说明自己能不能帮上忙。',
  ].join('\n');
}

function generateDemoAnswer(analysis, session = null) {
  const intent = analysis.intent;
  switch (intent) {
    case 'greeting':
      return answerGreeting();
    case 'capability':
      return answerCapability();
    case 'route':
      return answerRoute(analysis);
    case 'attraction':
      return answerAttraction(analysis);
    case 'city':
      return answerCity(analysis);
    case 'food':
      return answerFood(analysis);
    case 'season':
      return answerSeason(analysis);
    case 'transport':
      return answerTransport(analysis);
    case 'budget':
      return answerBudget(analysis);
    case 'tips':
      return answerTips(analysis);
    case 'overview':
      return answerOverview(analysis);
    case 'followup-day':
      return answerFollowupDay(analysis, session);
    case 'plan-practical':
      return answerPlanPractical(analysis, session);
    case 'plan-transport':
      return answerPlanTransport(analysis, session);
    case 'plan-stay':
      return answerPlanStay(analysis, session);
    case 'plan-refine':
      return answerPlanRefine(analysis, session);
    case 'general':
    default:
      return answerGeneral(analysis);
  }
}

module.exports = {
  generateDemoAnswer,
  formatTicket,
  daySpotHighlights,
  routeReminders,
};
