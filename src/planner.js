const {
  ATTRACTIONS,
  CITIES,
  CITY_ORDER_INDEX,
  getAttraction,
  getCity,
  getAttractionsByCity,
  cityName,
} = require('./knowledge');

// ── 逐日积木 ──────────────────────────────────────────────────────────────
// 每一块代表“一个可执行的旅行日”，包含当天的主要景点和停留时间。
// 路线模板组合这些积木；用户点名的小众景点则由 buildCustomPlan 自动生成兜底日。
const s = (time, title, duration, note = '') => ({ time, title, duration, note });

const DAY_BLOCKS = [
  // 大同
  {
    key: 'datong_1',
    city: 'datong',
    label: '大同',
    title: '云冈石窟与大同古城',
    theme: '北魏石窟 · 辽金古建',
    attractions: ['yungang', 'huayan_temple', 'shanhua_temple', 'nine_dragon_wall', 'datong_city_wall'],
    schedule: [
      s('08:30', '云冈石窟', '3–4 小时', '开门就进，先看第 16–20 窟，再回头细看第 5、6、12 窟。'),
      s('12:30', '回古城午餐', '1 小时', '刀削面、铜火锅都可以；下午从华严寺开始。'),
      s('14:00', '华严寺', '1.5 小时', '薄伽教藏殿的辽塑和“合掌露齿菩萨”不要错过。'),
      s('16:00', '善化寺 · 九龙壁', '1.5 小时', '两处相距不远，步行串联即可。'),
      s('18:00', '大同古城墙', '1 小时', '日落前登城，等古城灯光亮起。'),
    ],
    stay: '大同古城内',
    tips: ['云冈上午人最少；古城内步行多，穿舒服的鞋。', '如遇云冈部分洞窟保护性关闭，以现场为准。'],
  },
  {
    key: 'datong_2',
    city: 'datong',
    label: '大同',
    title: '悬空寺与北岳恒山',
    theme: '崖壁奇观 · 北岳山岳',
    attractions: ['hanging_temple', 'hengshan'],
    schedule: [
      s('07:30', '大同出发', '约 1.5 小时', '自驾或包车前往浑源；早点到悬空寺能少排一会儿。'),
      s('09:00', '悬空寺', '1.5–2 小时', '入寺票与登临票分开；登临限流，恐高可只远观。'),
      s('11:30', '北岳恒山', '3 小时', '索道、摆渡和门票分开，按体力选择上山方式。'),
      s('16:30', '返回大同', '约 1.5 小时', '若想省力，今晚也可住浑源。'),
    ],
    stay: '大同或浑源',
    tips: ['悬空寺登临受天气影响，雨雪大风天可能关闭。', '恒山台阶多，带水；傍晚返程预留时间。'],
  },
  {
    key: 'datong_3',
    city: 'datong',
    label: '大同',
    title: '土林与大同慢游',
    theme: '地质 · 城市留白',
    attractions: ['datong_tulin'],
    schedule: [
      s('09:00', '大同博物馆或古城补漏', '2.5 小时', '把前几天没看够的善化寺、华严寺或博物馆补上；博物馆通常周一闭馆。'),
      s('14:00', '大同土林', '2.5 小时', '下午光线斜下来时更好看，注意防晒和防风。'),
      s('18:30', '回古城晚餐', '', '铜火锅或刀削面，给行程收个尾。'),
    ],
    stay: '大同',
    tips: ['土林面积不大，日落前到最合适；不要攀爬土柱。'],
  },

  // 朔州
  {
    key: 'shuozhou_1',
    city: 'shuozhou',
    label: '应县',
    title: '应县木塔与朔州崇福寺',
    theme: '辽金木构 · 金代艺术',
    attractions: ['yingxian_pagoda', 'chongfu_temple'],
    schedule: [
      s('08:00', '大同出发', '约 1.5 小时', '包车或自驾到应县；也可从朔州城区出发。'),
      s('09:30', '应县木塔', '1.5 小时', '目前二层以上不开放登临，重点看一层大佛、塔身斗拱与匾额。'),
      s('12:00', '应县午餐', '1 小时', '尝尝应县凉粉。'),
      s('13:30', '崇福寺', '1 小时', '弥陀殿的金代木构、琉璃、壁画与彩塑是精华。'),
      s('16:00', '返回', '约 1 小时', '若下一站是大同，今晚仍住大同；也可住朔州。'),
    ],
    stay: '大同或朔州',
    tips: ['木塔内禁止烟火；殿内光线暗，不要开闪光灯。'],
  },
  {
    key: 'shuozhou_2',
    city: 'shuozhou',
    label: '右玉',
    title: '杀虎口与走西口',
    theme: '长城边塞 · 移民史',
    attractions: ['shahukou'],
    schedule: [
      s('09:00', '前往右玉', '约 1.5 小时', '从大同或朔州出发，风大，带件防风外套。'),
      s('10:30', '杀虎口关与长城', '2 小时', '走一段关城和长城残段，感受“口里口外”的分界。'),
      s('14:00', '右玉慢游', '2 小时', '秋季山色好，夏季适合避暑；餐饮选择少，备点水和干粮。'),
    ],
    stay: '右玉或朔州',
    tips: ['景点之间距离远，自驾/包车更实际。'],
  },

  // 忻州 · 五台山
  {
    key: 'wutaishan_1',
    city: 'xinzhou',
    label: '五台山',
    title: '台怀镇寺庙群',
    theme: '文殊道场 · 古建',
    attractions: ['wutaishan'],
    schedule: [
      s('09:00', '从上一站出发', '约 2.5–3 小时', '从大同或太原前往台怀镇，建议包车；公共交通需中转。'),
      s('13:00', '显通寺', '1.5 小时', '五台山首座寺院，铜殿与无量殿值得细看。'),
      s('15:00', '塔院寺', '1 小时', '大白塔是五台山的标志。'),
      s('16:30', '菩萨顶', '1 小时', '皇家寺院的黄色琉璃瓦在群山里很显眼。'),
      s('18:30', '台怀镇休息', '', '晚上气温下降，夏天也带件外套。'),
    ],
    stay: '台怀镇',
    tips: ['进山门票、车辆预约和寺庙小门票政策会调整，出发前看官方公告。', '进殿脱帽、不喧哗；拍僧人和法会前先征得同意。'],
  },
  {
    key: 'wutaishan_2',
    city: 'xinzhou',
    label: '五台山',
    title: '黛螺顶小朝台',
    theme: '朝台 · 台怀慢走',
    attractions: ['wutaishan'],
    schedule: [
      s('08:30', '黛螺顶', '2.5 小时', '走 1080 级台阶或乘索道登顶，俯瞰台怀镇。'),
      s('12:30', '午餐', '1 小时', '台怀镇吃素斋或面食。'),
      s('14:00', '殊像寺 · 罗睺寺', '2 小时', '两处相距不远，节奏放慢。'),
      s('16:30', '台怀镇自由', '', '如果对唐代木构感兴趣，可以把明天换成“南禅寺+佛光寺”。'),
    ],
    stay: '台怀镇',
    tips: ['黛螺顶台阶多，膝盖不好可乘索道；山上天气变化快。'],
  },
  {
    key: 'wutaishan_3',
    city: 'xinzhou',
    label: '五台山',
    title: '南禅寺与佛光寺：唐代木构双璧',
    theme: '唐代木构 · 古建朝圣',
    attractions: ['nanchan_temple', 'foguang_temple'],
    schedule: [
      s('07:30', '台怀镇出发', '约 1.5 小时', '两处都在台怀镇外，建议包车。'),
      s('09:00', '南禅寺', '1 小时', '现存最古老的唐代木构之一，殿内唐代彩塑很珍贵。'),
      s('11:00', '佛光寺', '1.5 小时', '东大殿的唐代木构、彩塑、壁画与题记是精华。'),
      s('13:00', '午餐', '1 小时', '豆村镇简单吃一口。'),
      s('15:00', '返回台怀镇', '约 1.5 小时', '下午回台怀，留一点时间休息。'),
    ],
    stay: '台怀镇',
    tips: ['两处文保单位的开放与拍摄规定严格，殿内不要拍照；出发前确认当天开放。'],
  },
  {
    key: 'xinzhou_1',
    city: 'xinzhou',
    label: '忻州',
    title: '雁门关与忻州古城',
    theme: '长城关隘 · 古城',
    attractions: ['yanmenguan'],
    schedule: [
      s('09:00', '雁门关', '2.5 小时', '走关城与长城段，风大，穿防滑鞋。'),
      s('13:00', '代县午餐', '1 小时', '简单吃一口，下午去忻州。'),
      s('15:00', '忻州古城', '2 小时', '以明清街巷为骨架的复建古城，适合逛吃。'),
    ],
    stay: '忻州',
    tips: ['雁门关景区化程度较高，历史信息量不小，建议请讲解。'],
  },

  // 太原
  {
    key: 'taiyuan_2',
    city: 'taiyuan',
    label: '太原',
    title: '晋祠与太原古县城',
    theme: '宋代古建 · 城市夜景',
    attractions: ['jinci', 'taiyuan_ancient_city'],
    schedule: [
      s('08:30', '晋祠', '3 小时', '圣母殿、鱼沼飞梁、献殿、周柏与难老泉都别错过；请讲解或租讲解器。'),
      s('12:30', '午餐', '1 小时', '晋祠附近或回市区再吃。'),
      s('14:00', '太原古县城', '2.5 小时', '傍晚亮灯后更有氛围，城内小景点和体验项目另收费。'),
      s('18:30', '晚餐', '1 小时', '回市区吃晋菜，或去钟楼街。'),
    ],
    stay: '太原',
    tips: ['晋祠在晋源区，和山西博物院不在同一处；不要把两个半天排成一个“博物院下午”。'],
  },
  {
    key: 'taiyuan_1',
    city: 'taiyuan',
    label: '太原',
    title: '山西博物院与钟楼街',
    theme: '博物馆 · 城市漫步',
    attractions: ['shanxi_museum', 'zhonglou_street'],
    schedule: [
      s('13:30', '山西博物院', '2.5–3 小时', '先看“晋魂”主线；16:00 停止入场，周一闭馆，需预约。'),
      s('17:30', '钟楼街 · 柳巷', '2 小时', '看民国建筑，顺便解决晚餐。'),
      s('19:30', '夜逛太原', '', '汾河散步或回酒店，给第二天留体力。'),
    ],
    stay: '太原',
    tips: ['这一天按“上午抵达/机动”设计；如果上午已在太原，可把晋祠补进来。'],
  },
  {
    key: 'taiyuan_3',
    city: 'taiyuan',
    label: '太原',
    title: '双塔寺与蒙山大佛',
    theme: '明代砖塔 · 北齐大佛',
    attractions: ['shuangta_temple', 'menggushan_buddha'],
    schedule: [
      s('08:30', '双塔寺', '1.5 小时', '两座明代砖塔是太原的城市名片，牡丹季更好看。'),
      s('10:30', '蒙山大佛', '2.5 小时', '北齐摩崖大佛，景区内需要步行。'),
      s('14:00', '汾河或自由活动', '', '把体力留给晚餐，或补一个博物馆。'),
    ],
    stay: '太原',
    tips: ['双塔寺和蒙山大佛都在太原西南方向，打车/包车更顺。'],
  },

  // 吕梁 · 碛口
  {
    key: 'lvliang_1',
    city: 'lvliang',
    label: '碛口',
    title: '碛口古镇与黄河落日',
    theme: '黄河古渡 · 晋商码头',
    attractions: ['qikou'],
    schedule: [
      s('13:30', '抵达碛口', '约 3 小时车程', '从太原过来约 3 小时；建议住古镇，别当天往返。'),
      s('14:30', '碛口老街', '2 小时', '货栈、票号旧址与石板路，想象明清黄河水运。'),
      s('17:00', '黑龙庙', '1 小时', '在半山腰看古镇屋顶与黄河落日。'),
    ],
    stay: '碛口古镇',
    tips: ['古镇住宿条件参差，提前看评价；傍晚河边风大。'],
  },
  {
    key: 'lvliang_2',
    city: 'lvliang',
    label: '碛口',
    title: '李家山村与西湾村',
    theme: '黄土山村 · 摄影',
    attractions: ['lijia_shan'],
    schedule: [
      s('08:30', '李家山村', '1.5 小时', '层叠的窑洞院落，进院拍照先征得村民同意。'),
      s('11:30', '西湾村', '1.5 小时', '碛口周边的晋商村落，游客少。'),
      s('14:00', '黄河边自由', '', '沿河散步或回古镇休息，给回程留体力。'),
    ],
    stay: '碛口',
    tips: ['山路窄，包车更省心；村里是生活区，不要随意推门。'],
  },

  // 晋中 · 平遥
  {
    key: 'pingyao_1',
    city: 'jinzhong',
    label: '平遥',
    title: '平遥古城：城墙、票号与县衙',
    theme: '世界遗产 · 晋商',
    attractions: ['pingyao'],
    schedule: [
      s('08:30', '古城墙', '1 小时', '登城看敌楼与街巷，先建立对古城的空间感。'),
      s('09:45', '日昇昌票号', '1 小时', '中国第一家票号的旧址，晋商金融史的现场。'),
      s('11:00', '平遥县衙', '1 小时', '看古代县级衙署的格局。'),
      s('14:00', '文庙', '1 小时', '科举与文教空间，和票号形成有趣对照。'),
      s('15:30', '城隍庙', '1 小时', '民间信仰与建筑装饰都值得细看。'),
      s('18:00', '明清街晚餐', '', '晚上可看《又见平遥》，需另购票。'),
    ],
    stay: '平遥古城内',
    tips: ['通票景点通常多日有效，不必一天刷完；清晨和夜晚的古城更有生活感。', '住在古城里，早上可以避开团队客流。'],
  },
  {
    key: 'pingyao_2',
    city: 'jinzhong',
    label: '平遥',
    title: '双林寺与镇国寺',
    theme: '明代彩塑 · 五代木构',
    attractions: ['shuanglin_temple', 'zhenguo_temple'],
    schedule: [
      s('08:30', '双林寺', '2 小时', '千佛殿韦驮像和满壁悬塑是重点，殿内不要用闪光灯。'),
      s('11:30', '镇国寺', '1.5 小时', '五代万佛殿，古建爱好者会喜欢；两地相距约 20 分钟车程。'),
      s('14:30', '回古城自由', '', '补齐没看的票号/文庙，或看《又见平遥》。'),
    ],
    stay: '平遥古城内',
    tips: ['城外两寺游客少，殿内光线暗，留出适应时间。'],
  },
  {
    key: 'pingyao_3',
    city: 'jinzhong',
    label: '平遥',
    title: '乔家大院与常家庄园',
    theme: '晋商大院 · 儒商园林',
    attractions: ['qiao_family', 'chang_family'],
    schedule: [
      s('08:30', '乔家大院', '2.5 小时', '听讲解再看砖木石雕，不要只走一圈。'),
      s('12:00', '祁县午餐', '1 小时', '简单吃一口，下午去榆次。'),
      s('13:30', '常家庄园', '2.5 小时', '书院与静园给“大院行程”留一点园林的余地。'),
      s('16:30', '返程', '', '可回平遥，也可直接去太原；按下一站安排。'),
    ],
    stay: '平遥或太原',
    tips: ['两个大院都请讲解才不白看；如果时间紧，乔家与王家二选一。'],
  },
  {
    key: 'pingyao_4',
    city: 'jinzhong',
    label: '平遥',
    title: '王家大院与张壁古堡',
    theme: '晋商大院 · 古堡暗道',
    attractions: ['wang_family', 'zhangbi'],
    schedule: [
      s('08:00', '平遥出发', '约 1 小时', '包车或自驾到灵石/介休方向。'),
      s('09:00', '王家大院', '3 小时', '高家崖与红门堡规模很大，穿舒服的鞋。'),
      s('12:30', '午餐', '1 小时', '介休/灵石简单吃。'),
      s('14:00', '张壁古堡', '1.5 小时', '地下地道较窄，跟讲解走更有意思。'),
      s('16:30', '返程', '', '回平遥或住介休。'),
    ],
    stay: '平遥或介休',
    tips: ['两个点位都需要步行和讲解；地道幽闭，量力而行。'],
  },
  {
    key: 'pingyao_5',
    city: 'jinzhong',
    label: '平遥',
    title: '绵山',
    theme: '寒食清明 · 悬崖古建',
    attractions: ['mianshan'],
    schedule: [
      s('07:30', '平遥出发', '约 1.5 小时', '包车到介休绵山。'),
      s('09:00', '绵山', '5 小时', '抱腹岩、悬崖栈道、大罗宫；景区大，观光车和索道分段收费。'),
      s('15:30', '返程', '', '回平遥或介休，体力消耗较大。'),
    ],
    stay: '平遥或介休',
    tips: ['山路多，穿防滑鞋；夏季山上也凉，带薄外套。'],
  },

  // 阳泉
  {
    key: 'yangquan_1',
    city: 'yangquan',
    label: '阳泉',
    title: '娘子关与水上人家',
    theme: '长城关隘 · 流水',
    attractions: ['nvziguan'],
    schedule: [
      s('08:00', '太原或阳泉出发', '约 1–1.5 小时', '高铁到阳泉北或普速到娘子关站，再转车。'),
      s('09:30', '娘子关关城', '2 小时', '走一段长城，看太行山口。'),
      s('12:00', '午餐', '1 小时', '平定一带吃面食。'),
      s('13:30', '水帘洞瀑布与水上人家', '2 小时', '雨季水量更好，石面湿滑注意脚下。'),
      s('16:00', '返程', '', '可回太原或住阳泉。'),
    ],
    stay: '太原或阳泉',
    tips: ['台阶和石面湿滑，雨天尤其注意；不要越过瀑布护栏。'],
  },

  // 长治
  {
    key: 'changzhi_1',
    city: 'changzhi',
    label: '长治',
    title: '八泉峡',
    theme: '太行峡谷 · 山水',
    attractions: ['baquan_gorge'],
    schedule: [
      s('07:30', '长治出发', '约 1.5 小时', '包车/自驾到壶关八泉峡，建议早到避排队。'),
      s('09:00', '八泉峡', '5–6 小时', '游船、索道、观光电梯分段收费；先定好组合。'),
      s('15:30', '返程', '', '回长治市区，晚餐吃上党腊驴肉或羊汤。'),
    ],
    stay: '长治',
    tips: ['至少留一整天；冬季部分水上项目会停，出发前确认。'],
  },
  {
    key: 'changzhi_2',
    city: 'changzhi',
    label: '长治',
    title: '通天峡',
    theme: '太行峡谷 · 溪瀑',
    attractions: ['tongtian_gorge'],
    schedule: [
      s('08:30', '长治出发', '约 1.5 小时', '包车前往平顺通天峡。'),
      s('10:00', '通天峡', '3–4 小时', '沿峡谷步道走，雨后水量更足，注意湿滑。'),
      s('15:00', '返程', '', '回长治；时间够可补上党门。'),
    ],
    stay: '长治',
    tips: ['与八泉峡二选一即可；峡谷里比市区凉，带外套。'],
  },
  {
    key: 'changzhi_3',
    city: 'changzhi',
    label: '长治',
    title: '长治古建：观音堂、法兴寺与崇庆寺',
    theme: '明代悬塑 · 宋塑',
    attractions: ['guanyin_hall', 'faxing_temple', 'chongqing_temple'],
    schedule: [
      s('08:30', '长治观音堂', '45 分钟', '满堂明代悬塑，空间不大但密度很高。'),
      s('10:00', '法兴寺', '1.5 小时', '唐塔、燃灯塔与圆觉殿宋塑。'),
      s('12:30', '长子午餐', '1 小时', '长子炒饼可以尝尝。'),
      s('14:00', '崇庆寺', '1.5 小时', '大士殿十八罗汉宋塑是精华。'),
    ],
    stay: '长治',
    tips: ['殿内拍摄规定严格，不要开闪光灯；法兴寺和崇庆寺开放情况提前确认。'],
  },

  // 晋城
  {
    key: 'jincheng_1',
    city: 'jincheng',
    label: '晋城',
    title: '皇城相府与郭峪古城',
    theme: '城堡官宅 · 明代古堡',
    attractions: ['huangcheng_xiangfu', 'guoyu_ancient_city'],
    schedule: [
      s('08:30', '皇城相府', '3 小时', '御书楼、河山楼、藏兵洞；演出场次以当天公告为准。'),
      s('12:30', '午餐', '1 小时', '阳城一带吃面食。'),
      s('14:00', '郭峪古城', '1.5 小时', '城墙、豫楼与汤帝庙，游客比皇城相府少。'),
      s('16:30', '返程', '', '回晋城或住阳城。'),
    ],
    stay: '晋城或阳城',
    tips: ['两个古堡都需要步行；城上台阶多，穿防滑鞋。'],
  },
  {
    key: 'jincheng_2',
    city: 'jincheng',
    label: '晋城',
    title: '王莽岭与锡崖沟挂壁公路',
    theme: '太行云海 · 挂壁公路',
    attractions: ['wangmangling'],
    schedule: [
      s('07:30', '晋城出发', '约 2 小时', '包车或自驾到陵川；想看云海可住景区附近。'),
      s('09:30', '王莽岭', '4 小时', '天气决定体验，大雾天就先看挂壁公路。'),
      s('14:00', '锡崖沟挂壁公路', '1.5 小时', '沿公路观景，不要在车道上停留拍照。'),
      s('16:30', '返程', '', '回晋城或住陵川。'),
    ],
    stay: '晋城或陵川',
    tips: ['山上天气多变，带防风外套；景区交通与门票分开。'],
  },
  {
    key: 'jincheng_3',
    city: 'jincheng',
    label: '晋城',
    title: '青莲寺与湘峪古堡',
    theme: '唐代彩塑 · 明代古堡',
    attractions: ['qinglian_temple', 'xiangyu_castle'],
    schedule: [
      s('08:30', '青莲寺', '1.5 小时', '古青莲寺的唐代彩塑是精华，殿内不要拍照。'),
      s('11:00', '前往沁水', '约 1.5 小时', '自驾/包车转场。'),
      s('12:30', '午餐', '1 小时', '简单吃一口。'),
      s('13:30', '湘峪古堡', '2 小时', '蜂窝城墙与藏兵洞，防御感很强。'),
      s('16:00', '返程', '', '回晋城。'),
    ],
    stay: '晋城',
    tips: ['一天两个点已经比较满，别再加第三个。'],
  },

  // 临汾
  {
    key: 'linfen_1',
    city: 'linfen',
    label: '临汾',
    title: '壶口瀑布',
    theme: '黄河 · 瀑布',
    attractions: ['hukou_waterfall'],
    schedule: [
      s('09:30', '前往壶口', '约 2 小时', '从临汾出发约 2 小时；若从平遥直接过来，建议包车约 3.5 小时，路上留足时间。'),
      s('12:30', '壶口瀑布', '2 小时', '观瀑平台、龙洞（如开放）与主瀑近景。'),
      s('15:00', '自由观瀑', '1 小时', '水雾会打湿手机和衣服；带防水外套。'),
      s('16:00', '返回临汾', '约 1 小时', '当晚住临汾或吉县。'),
    ],
    stay: '临汾',
    tips: ['水量随季节变化；4–5 月桃花汛、9–10 月秋汛更壮观。', '护栏外不要行走，景区步道湿滑。'],
  },
  {
    key: 'linfen_2',
    city: 'linfen',
    label: '临汾',
    title: '洪洞大槐树与广胜寺',
    theme: '寻根文化 · 元代壁画',
    attractions: ['huai_tree', 'guangsheng_temple'],
    schedule: [
      s('08:30', '洪洞大槐树', '2 小时', '读明代移民史与寻根文化，请讲解更有收获。'),
      s('11:00', '午餐', '1 小时', '洪洞吃碗羊杂或面。'),
      s('13:00', '广胜寺', '2 小时', '飞虹塔与水神庙元代壁画；殿内不要拍照。'),
      s('15:30', '返程', '', '回临汾。'),
    ],
    stay: '临汾',
    tips: ['广胜寺分上寺、下寺和水神庙，沿山势上下；壁画保护严格。'],
  },
  {
    key: 'linfen_3',
    city: 'linfen',
    label: '临汾',
    title: '隰县小西天',
    theme: '明代满堂悬塑',
    attractions: ['xiaoxitian'],
    schedule: [
      s('08:00', '临汾出发', '约 2 小时', '包车或自驾到隰县；提前确认预约与开放。'),
      s('10:00', '小西天', '1.5 小时', '大雄宝殿的满堂悬塑是明代悬塑的高峰。'),
      s('12:00', '隰县午餐', '1 小时', '简单吃一口。'),
      s('14:00', '返程', '约 2 小时', '回临汾，晚间休息。'),
    ],
    stay: '临汾',
    tips: ['殿内可能限流、禁拍；不要触摸悬塑，听从现场引导。'],
  },

  // 运城
  {
    key: 'yuncheng_1',
    city: 'yuncheng',
    label: '运城',
    title: '解州关帝庙与运城盐湖',
    theme: '武庙之冠 · 盐湖',
    attractions: ['guandi_temple', 'yuncheng_salt_lake'],
    schedule: [
      s('09:00', '解州关帝庙', '2 小时', '崇宁殿、春秋楼与结义园；这是信仰场所，保持安静。'),
      s('12:00', '午餐', '1 小时', '解州羊肉泡可以尝尝。'),
      s('14:00', '运城盐湖', '2.5 小时', '环湖看盐田；漂浮/黑泥体验另收费，夏天颜色更明显。'),
      s('17:30', '返回市区', '', '住运城。'),
    ],
    stay: '运城',
    tips: ['盐湖不要自行下水；防晒、补水，盐水入眼及时冲洗。'],
  },
  {
    key: 'yuncheng_2',
    city: 'yuncheng',
    label: '运城',
    title: '永乐宫与鹳雀楼',
    theme: '元代壁画 · 黄河名楼',
    attractions: ['yongle_palace', 'guanque_tower'],
    schedule: [
      s('08:00', '运城出发', '约 1.5 小时', '自驾/包车到芮城永乐宫。'),
      s('09:30', '永乐宫', '2 小时', '三清殿《朝元图》与纯阳殿壁画；壁画禁止拍照。'),
      s('12:00', '午餐', '1 小时', '芮城县城简单吃。'),
      s('14:00', '鹳雀楼', '1.5 小时', '登楼看黄河，日落前氛围更好。'),
      s('16:00', '返程', '', '回运城或住永济。'),
    ],
    stay: '运城或永济',
    tips: ['一天两个点已经比较紧，别再加普救寺；壁画部分请讲解。'],
  },
  {
    key: 'yuncheng_3',
    city: 'yuncheng',
    label: '运城',
    title: '普救寺与李家大院',
    theme: '西厢记 · 晋南民居',
    attractions: ['pujiu_temple', 'li_family_compound'],
    schedule: [
      s('08:30', '普救寺', '1.5 小时', '莺莺塔的回音体验要按现场提示来，不要大喊。'),
      s('11:00', '午餐', '1 小时', '永济或万荣简单吃。'),
      s('12:30', '李家大院', '2 小时', '晋南民居的砖木雕与善文化叙事。'),
      s('15:30', '返程', '', '回运城。'),
    ],
    stay: '运城',
    tips: ['普救寺与李家大院相距约 1 小时车程，包车最省心。'],
  },
];

const BLOCK_BY_KEY = new Map(DAY_BLOCKS.map((block) => [block.key, block]));

// 城市默认积木顺序，决定“某城玩几天”时先选哪些日块。
const CITY_BLOCKS = {
  datong: ['datong_1', 'datong_2', 'datong_3'],
  shuozhou: ['shuozhou_1', 'shuozhou_2'],
  xinzhou: ['wutaishan_1', 'wutaishan_2', 'wutaishan_3', 'xinzhou_1'],
  taiyuan: ['taiyuan_2', 'taiyuan_1', 'taiyuan_3'],
  lvliang: ['lvliang_1', 'lvliang_2'],
  jinzhong: ['pingyao_1', 'pingyao_2', 'pingyao_3', 'pingyao_4', 'pingyao_5'],
  yangquan: ['yangquan_1'],
  changzhi: ['changzhi_1', 'changzhi_2', 'changzhi_3'],
  jincheng: ['jincheng_1', 'jincheng_2', 'jincheng_3'],
  linfen: ['linfen_1', 'linfen_2', 'linfen_3'],
  yuncheng: ['yuncheng_1', 'yuncheng_2', 'yuncheng_3'],
};

const CITY_PRIORITY = {
  datong: 6,
  jinzhong: 6,
  xinzhou: 5,
  taiyuan: 5,
  linfen: 4,
  yuncheng: 4,
  changzhi: 3,
  jincheng: 3,
  shuozhou: 2,
  lvliang: 2,
  yangquan: 1,
};

const CITY_LABEL = new Map(CITIES.map((city) => [city.key, city.name]));
const CITY_IDEAL = new Map(CITIES.map((city) => [city.key, city.idealDays]));

// 路线模板：下标是“把这条线走成几天”。超过最长天数时会自动追加机动日。
const PRESETS = {
  central: {
    name: '太原·平遥慢线',
    subtitle: '第一次来山西，先把晋祠、博物院和平遥古城看清。',
    idealFor: '初次到访 · 慢节奏 · 带父母',
    maps: {
      1: ['taiyuan_2'],
      2: ['taiyuan_2', 'taiyuan_1'],
      3: ['taiyuan_2', 'pingyao_1', 'pingyao_2'],
      4: ['taiyuan_2', 'taiyuan_1', 'pingyao_1', 'pingyao_2'],
      5: ['taiyuan_2', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'pingyao_3'],
      6: ['taiyuan_2', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'pingyao_3', 'pingyao_4'],
      7: ['taiyuan_2', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'pingyao_3', 'pingyao_4', 'pingyao_5'],
    },
  },
  north: {
    name: '晋北古建线',
    subtitle: '云冈、悬空寺、五台山与晋祠，沿大西高铁一路向南。',
    idealFor: '古建爱好者 · 第一次来山西',
    maps: {
      1: ['datong_1'],
      2: ['datong_1', 'datong_2'],
      3: ['datong_1', 'datong_2', 'taiyuan_1'],
      4: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1'],
      5: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1', 'pingyao_1'],
      6: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1', 'pingyao_1', 'pingyao_2'],
      7: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'linfen_1'],
      8: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'linfen_1', 'yuncheng_1'],
      9: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'linfen_1', 'yuncheng_1', 'yuncheng_2'],
      10: ['datong_1', 'datong_2', 'wutaishan_1', 'taiyuan_1', 'pingyao_1', 'pingyao_2', 'linfen_1', 'yuncheng_1', 'yuncheng_2', 'yuncheng_3'],
    },
  },
  jinshang: {
    name: '晋商大院线',
    subtitle: '平遥、乔家、王家与常家，把票号和大院串成一条线。',
    idealFor: '晋商文化 · 古建 · 摄影',
    maps: {
      1: ['pingyao_1'],
      2: ['pingyao_1', 'pingyao_2'],
      3: ['pingyao_1', 'pingyao_2', 'pingyao_3'],
      4: ['taiyuan_1', 'pingyao_1', 'pingyao_2', 'pingyao_3'],
      5: ['taiyuan_1', 'taiyuan_2', 'pingyao_1', 'pingyao_2', 'pingyao_3'],
      6: ['taiyuan_1', 'taiyuan_2', 'pingyao_1', 'pingyao_2', 'pingyao_3', 'pingyao_4'],
      7: ['taiyuan_1', 'taiyuan_2', 'pingyao_1', 'pingyao_2', 'pingyao_3', 'pingyao_4', 'pingyao_5'],
    },
  },
  yellowriver: {
    name: '晋南黄河线',
    subtitle: '壶口瀑布、洪洞大槐树、关帝庙、永乐宫与鹳雀楼。',
    idealFor: '黄河 · 古建 · 寻根',
    maps: {
      1: ['linfen_1'],
      2: ['linfen_1', 'yuncheng_1'],
      3: ['linfen_1', 'yuncheng_1', 'yuncheng_2'],
      4: ['linfen_2', 'linfen_1', 'yuncheng_1', 'yuncheng_2'],
      5: ['linfen_2', 'linfen_1', 'yuncheng_1', 'yuncheng_2', 'yuncheng_3'],
      6: ['taiyuan_1', 'linfen_2', 'linfen_1', 'yuncheng_1', 'yuncheng_2', 'yuncheng_3'],
      7: ['taiyuan_1', 'taiyuan_2', 'linfen_2', 'linfen_1', 'yuncheng_1', 'yuncheng_2', 'yuncheng_3'],
    },
  },
  taihang: {
    name: '太行山水线',
    subtitle: '八泉峡、通天峡、皇城相府与王莽岭，换一种山西表情。',
    idealFor: '自然风光 · 自驾 · 摄影',
    maps: {
      1: ['changzhi_1'],
      2: ['changzhi_1', 'jincheng_1'],
      3: ['changzhi_1', 'jincheng_1', 'jincheng_2'],
      4: ['changzhi_1', 'changzhi_2', 'jincheng_1', 'jincheng_2'],
      5: ['changzhi_1', 'changzhi_2', 'jincheng_1', 'jincheng_2', 'jincheng_3'],
      6: ['changzhi_1', 'changzhi_2', 'changzhi_3', 'jincheng_1', 'jincheng_2', 'jincheng_3'],
    },
  },
  wutaishan: {
    name: '清凉五台线',
    subtitle: '以台怀镇为中心，给五台山留足时间。',
    idealFor: '礼佛 · 避暑 · 古建',
    maps: {
      1: ['wutaishan_1'],
      2: ['wutaishan_1', 'wutaishan_2'],
      3: ['wutaishan_1', 'wutaishan_2', 'wutaishan_3'],
      4: ['wutaishan_1', 'wutaishan_2', 'wutaishan_3', 'xinzhou_1'],
    },
  },
};

const TRANSPORT_HINTS = {
  '大同>太原': '大同南→太原南：高铁约 1 小时 50 分，建议选早班车。',
  '大同>五台山': '大同→五台山台怀镇：包车/自驾约 3 小时；公共交通需在忻州中转。',
  '大同>应县': '大同→应县木塔：包车/自驾约 1 小时 20 分。',
  '大同>平遥': '大同南→平遥古城站：高铁约 3 小时（常在太原换乘）。',
  '大同>临汾': '大同南→临汾西：高铁约 3 小时（常在太原换乘）。',
  '太原>大同': '太原南→大同南：高铁约 1 小时 50 分。',
  '太原>五台山': '太原→五台山台怀镇：包车/大巴约 3 小时。',
  '太原>应县': '太原→应县：包车/大巴约 2.5–3 小时。',
  '太原>平遥': '太原南→平遥古城站：高铁约 30 分钟；站到古城约 20 分钟车程。',
  '太原>临汾': '太原南→临汾西：高铁约 1 小时 10 分；去壶口还需转车约 2 小时。',
  '太原>运城': '太原南→运城北：高铁约 2 小时。',
  '太原>长治': '太原南→长治东：高铁约 1 小时；去八泉峡再约 1.5 小时车程。',
  '太原>晋城': '太原南→晋城东：郑太高铁约 2 小时。',
  '太原>阳泉': '太原南→阳泉北：高铁约 40 分钟；娘子关再转车约 1 小时。',
  '太原>碛口': '太原→碛口古镇：包车/自驾约 3 小时；也可先到吕梁再转车。',
  '太原>忻州': '太原南→忻州西：高铁约 40 分钟。',
  '五台山>太原': '五台山台怀镇→太原：包车/大巴约 3 小时。',
  '五台山>平遥': '五台山→平遥：包车约 4 小时，或经太原换乘高铁。',
  '五台山>大同': '五台山台怀镇→大同：包车/自驾约 3 小时。',
  '五台山>忻州': '五台山台怀镇→忻州市区：包车约 2 小时。',
  '应县>太原': '应县→太原：包车/大巴约 2.5–3 小时。',
  '应县>大同': '应县木塔→大同：包车/自驾约 1 小时 20 分。',
  '平遥>太原': '平遥古城站→太原南：高铁约 30 分钟。',
  '平遥>临汾': '平遥古城站→临汾西：高铁约 1 小时；再转车约 2 小时到壶口。',
  '平遥>大同': '平遥古城站→大同南：高铁约 3 小时（常在太原换乘）。',
  '平遥>运城': '平遥古城站→运城北：高铁约 2 小时。',
  '平遥>晋城': '平遥→晋城：包车约 3.5 小时，公共交通需中转。',
  '临汾>运城': '临汾西→运城北：高铁约 1 小时。',
  '临汾>平遥': '临汾西→平遥古城站：高铁约 1 小时。',
  '临汾>太原': '临汾西→太原南：高铁约 1 小时 10 分。',
  '临汾>晋城': '临汾→晋城：包车约 3.5 小时。',
  '运城>太原': '运城北→太原南：高铁约 2 小时。',
  '运城>临汾': '运城北→临汾西：高铁约 1 小时。',
  '运城>晋城': '运城→晋城：自驾约 3 小时；公共交通需中转。',
  '运城>平遥': '运城北→平遥古城站：高铁约 2 小时。',
  '晋城>长治': '晋城→长治：自驾约 1.5 小时。',
  '长治>晋城': '长治→晋城：自驾约 1.5 小时。',
  '长治>太原': '长治东→太原南：高铁约 1 小时。',
  '阳泉>太原': '阳泉北→太原南：高铁约 40 分钟。',
  '碛口>太原': '碛口→太原：包车约 3 小时（先到离石再转）。',
  '忻州>五台山': '忻州市区→五台山台怀镇：包车约 2 小时。',
  '太原>晋中': '太原南→平遥古城站：高铁约 30 分钟。',
  '临汾>壶口': '临汾→壶口瀑布：包车/自驾约 2 小时。',
};

// ── 文本解析小工具 ────────────────────────────────────────────────────────

const CN_DIGITS = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function parseChineseNumber(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) return Number(text);
  if (!/^[一二两三四五六七八九十]+$/.test(text)) return null;
  if (text === '十') return 10;
  if (text.includes('十')) {
    const [left, right] = text.split('十');
    const tens = left ? CN_DIGITS[left] : 1;
    const ones = right ? CN_DIGITS[right] : 0;
    if (tens == null || ones == null) return null;
    return tens * 10 + ones;
  }
  let total = 0;
  for (const char of text) {
    if (!CN_DIGITS[char]) return null;
    total = total * 10 + CN_DIGITS[char];
  }
  return total;
}

function parseDays(text) {
  const raw = String(text || '');
  // 支持“第 2 天”这种追问，不要把它误判为新的多日行程。
  const digitMatch = raw.match(/(?<!第)(\d{1,2})\s*(?:天|日)\s*(?:游|行程)?/);
  const cnMatch = raw.match(/(?<!第)([一二两三四五六七八九十]{1,3})\s*(?:天|日)\s*(?:游|行程)?/);
  const weekMatch = raw.match(/([一两二三四\d])\s*(?:周|星期)/);
  const candidates = [];
  if (digitMatch) candidates.push({ index: digitMatch.index, days: Number(digitMatch[1]) });
  if (cnMatch) {
    // “一两天”“两三天”是口语里的约数，取上界更符合行程规划的预期。
    const rawNum = cnMatch[1];
    let parsed;
    if (/^[一二两三四五六七八九]{2,3}$/.test(rawNum)) {
      const chars = Array.from(rawNum);
      parsed = CN_DIGITS[chars[chars.length - 1]];
    } else {
      parsed = parseChineseNumber(rawNum);
    }
    if (parsed) candidates.push({ index: cnMatch.index, days: parsed });
  }
  if (weekMatch) {
    const n = parseChineseNumber(weekMatch[1]);
    if (n) candidates.push({ index: weekMatch.index, days: n * 7 });
  }
  if (raw.includes('周末') && !candidates.length) {
    candidates.push({ index: raw.indexOf('周末'), days: 2 });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.index - b.index);
  const found = candidates[0].days;
  if (!Number.isFinite(found) || found < 1) return null;
  return Math.min(found, 14);
}

function detectPreferences(text) {
  const raw = String(text || '');
  const matches = (pattern) => pattern.test(raw);
  return {
    relaxed: matches(/轻松|慢一点|慢游|悠闲|不赶|别太累|休闲|带父母|带老人|父母|老人|长辈|亲子|孩子|小朋友/),
    family: matches(/父母|老人|长辈|亲子|孩子|小朋友/),
    tight: matches(/紧凑|特种兵|暴走|时间紧|周末/),
    interests: {
      ancient: matches(/古建|木构|石窟|佛像|寺庙|寺院|壁画|彩塑|悬塑|斗拱|古堡/),
      merchant: matches(/晋商|大院|票号|乔家|王家|常家/),
      yellowriver: matches(/黄河|壶口|瀑布/),
      nature: matches(/太行|峡谷|自然|山水|徒步|爬山|避暑|冰洞|草原/),
      buddhism: matches(/五台山|佛教|礼佛|朝台|文殊/),
      food: matches(/美食|好吃的|吃什么|碳水|小吃|面食/),
    },
    wantsRoute: matches(/行程|路线|怎么玩|怎么安排|如何安排|怎么走|规划|日游|天游|玩几天|安排|顺序|先去|再去|带父母|亲子/),
  };
}

function choosePresetKey(days, prefs) {
  if (prefs.family || prefs.relaxed) return 'central';
  if (prefs.interests.merchant) return 'jinshang';
  if (prefs.interests.yellowriver) return 'yellowriver';
  if (prefs.interests.buddhism) return 'wutaishan';
  if (prefs.interests.ancient) return 'north';
  if (prefs.interests.nature) return 'taihang';
  if (days && days <= 4) return 'central';
  return 'north';
}

function getTransportHint(fromLabel, toLabel) {
  if (!fromLabel || !toLabel || fromLabel === toLabel) return null;
  return TRANSPORT_HINTS[`${fromLabel}>${toLabel}`] || null;
}

function attractionName(id) {
  return getAttraction(id)?.name || '';
}

function tagsForBlock(block) {
  const tags = new Set();
  for (const id of block.attractions || []) {
    for (const tag of getAttraction(id)?.tags || []) tags.add(tag);
  }
  return Array.from(tags).slice(0, 4);
}

/**
 * 用户点名了模板之外的景点时，生成一个“兜底日”。
 */
function makeFallbackBlock(cityKey, attractionIds, index) {
  const city = getCity(cityKey) || { name: cityKey, key: cityKey };
  const items = attractionIds.map(getAttraction).filter(Boolean);
  if (!items.length) return null;
  const title = items.map((item) => item.name).join('与');
  const schedule = [];
  if (items.length === 1) {
    schedule.push(s('08:30', items[0].name, items[0].duration, items[0].intro));
    schedule.push(s('14:00', '周边自由', '', '按体力补一个附近的点，或回市区休息。'));
  } else {
    items.slice(0, 2).forEach((item, i) => {
      schedule.push(s(i === 0 ? '08:30' : '14:00', item.name, item.duration, item.intro));
    });
  }
  const themes = new Set(items.flatMap((item) => item.tags || []));
  return {
    key: `custom_${cityKey}_${index}`,
    city: cityKey,
    label: city.name,
    title,
    theme: Array.from(themes).slice(0, 3).join(' · ') || '山西旅行',
    attractions: items.map((item) => item.id),
    schedule,
    stay: `${city.name}市区或景区附近`,
    tips: items.flatMap((item) => item.tips || []).slice(0, 2),
    custom: true,
  };
}

function makeFlexBlock(cityKey, index) {
  const city = getCity(cityKey) || { name: cityKey };
  return {
    key: `flex_${cityKey}_${index}`,
    city: cityKey,
    label: city.name,
    title: '机动日：慢逛与补漏',
    theme: '机动 · 慢游',
    attractions: [],
    schedule: [
      s('上午', '睡到自然醒', '', '把前几天没看够的点补上，或去当地博物馆、市场转转。'),
      s('下午', '自由安排', '', '带父母或孩子时，这一天可以真正放慢；也可以临时换一个近郊点位。'),
      s('晚上', '本地收尾', '', '找一家本地馆子，留点时间写旅行手记。'),
    ],
    stay: `${city.name}市区`,
    tips: ['机动日是为了让整条路线不赶；如果还有想看的点，可随时替换。'],
    flex: true,
  };
}

function createPlanSeed(source, days, requestedDays, assumedDays, warnings = []) {
  return {
    source,
    days,
    requestedDays,
    assumedDays,
    warnings,
    blocks: [],
  };
}

function planFromBlocks(blocks, options) {
  const {
    seed,
    presetKey,
    presetMeta,
    originLabel,
    prefs,
    targetDays,
    originalDays,
    assumedDays,
    adjusted = false,
    warnings = [],
    flexDays = [],
    extraDayCount = 0,
  } = options;

  const allBlocks = [...blocks, ...flexDays];
  const itinerary = [];
  const transport = [];
  const usedAttractions = new Set();
  let previousLabel = originLabel || null;
  let originNode = originLabel;

  allBlocks.forEach((block, index) => {
    const day = index + 1;
    let arrival = null;
    if (previousLabel && previousLabel !== block.label) {
      arrival = getTransportHint(previousLabel, block.label);
      if (!arrival) {
        arrival = `${previousLabel} → ${block.label}：车程请以导航/12306 为准，给转场留出半天余量。`;
      }
      transport.push(arrival);
    } else if (day === 1 && originNode) {
      arrival = getTransportHint(originNode, block.label);
      if (arrival) transport.push(arrival);
    }
    previousLabel = block.label;
    let schedule = block.schedule;
    if (block.custom && schedule.length) {
      schedule = schedule.map((item) => ({
        ...item,
        note: item.note ? item.note.slice(0, 90) : item.note,
      }));
    }
    itinerary.push({
      day,
      city: block.label,
      cityKey: block.city,
      title: block.title,
      theme: block.theme,
      arrival,
      schedule,
      stay: block.stay,
      tips: block.tips || [],
      attractionIds: block.attractions || [],
      flex: Boolean(block.flex),
    });
    for (const id of block.attractions || []) usedAttractions.add(id);
  });

  const route = [];
  for (const day of itinerary) {
    if (route[route.length - 1] !== day.city) route.push(day.city);
  }

  const totalDays = targetDays;
  const nights = Math.max(0, totalDays - 1);
  const ticketSum = Array.from(usedAttractions)
    .map(getAttraction)
    .filter(Boolean)
    .reduce((sum, attr) => sum + (typeof attr.ticket === 'number' ? attr.ticket : 0), 0);
  const unknownTicketCount = Array.from(usedAttractions)
    .map(getAttraction)
    .filter((attr) => attr && attr.ticket == null).length;

  const low = ticketSum + totalDays * 140 + nights * 160 + totalDays * 40;
  const high = ticketSum + totalDays * 240 + nights * 325 + totalDays * 80;
  const formatYuan = (value) => `¥${value.toLocaleString('zh-CN')}`;

  const notes = [];
  notes.push('行程按第一天上午可开始游览来排；若首日中午才到，先把室内博物馆或夜景放到首日。');
  notes.push('门票为成人首道门票参考价，观光车、索道、演出等另计，出发前以官方最新公示为准。');
  if (usedAttractions.has('hanging_temple')) notes.push('悬空寺登临需另购票且限流，大风、雨雪天可能临时关闭。');
  if (usedAttractions.has('wutaishan')) notes.push('五台山进山门票、车辆预约和寺庙小门票政策会调整；台怀镇早晚很凉。');
  if (usedAttractions.has('pingyao')) notes.push('平遥古城进城免费，景点通票通常多日有效；《又见平遥》需单独购票。');
  if (usedAttractions.has('hukou_waterfall')) notes.push('壶口瀑布水量随季节变化，观瀑步道会湿滑，靠近瀑布请保护好手机。');
  if (usedAttractions.has('xiaoxitian')) notes.push('小西天等文保单位可能限流或分批入殿，殿内遵循禁拍/禁触摸规定。');
  notes.push('山西博物院等博物馆通常周一闭馆；云冈石窟、悬空寺、五台山等热门点建议提前预约。');

  const mergedPrefs = prefs || {};
  const pace = mergedPrefs.family || mergedPrefs.relaxed ? '轻松' : mergedPrefs.tight ? '紧凑' : '经典';
  const idealFor = presetMeta?.idealFor || (mergedPrefs.family ? '带父母/亲子 · 慢节奏' : mergedPrefs.interests?.ancient ? '古建爱好者' : '山西旅行');
  const title = `${totalDays}天${nights ? `${nights}晚` : ''} · ${presetMeta?.name || '山西定制线'}`;

  const routeLine = originLabel ? `${originLabel}出发 · ${route.join(' → ')}` : route.join(' → ');

  return {
    title,
    name: presetMeta?.name || '山西定制线',
    subtitle: presetMeta?.subtitle || '按你想去的地方，尽量少折返地排在一起。',
    days: totalDays,
    nights,
    requestedDays: seed.requestedDays,
    assumedDays: Boolean(assumedDays),
    adjusted: Boolean(adjusted),
    warnings,
    route,
    routeLine,
    originLabel: originLabel || null,
    startCity: originLabel || route[0] || null,
    endCity: route[route.length - 1] || null,
    pace,
    idealFor,
    season: '4–10 月整体最舒服；晋北夏季凉爽，壶口看 4–5 月桃花汛或 9–10 月秋汛。',
    intro: presetMeta?.subtitle || '按你想去的地方，尽量少折返地排在一起。',
    budget: {
      tickets: `约 ${formatYuan(ticketSum)}/人${unknownTicketCount ? '（部分点位票价未计入）' : ''}`,
      total: `约 ${formatYuan(low)}–${formatYuan(high).replace('¥', '')}/人`,
      note: '按成人、双人分摊房费估算餐饮+住宿+市内短途；不含城际大交通、包车、演出和讲解。',
    },
    transport,
    notes,
    itinerary,
    presetKey: presetKey || null,
    flexDays: extraDayCount || 0,
  };
}

function pickPresetBlocks(presetKey, days) {
  const preset = PRESETS[presetKey] || PRESETS.north;
  const maps = preset.maps;
  const maxKey = Math.max(...Object.keys(maps).map(Number));
  let chosenDays = days;
  let extra = 0;
  if (!maps[days]) {
    if (days > maxKey) {
      chosenDays = maxKey;
      extra = days - maxKey;
    } else {
      chosenDays = Object.keys(maps)
        .map(Number)
        .sort((a, b) => a - b)
        .find((n) => n >= days) || maxKey;
      extra = Math.max(0, days - chosenDays);
    }
  }
  return {
    blockKeys: maps[chosenDays] || [],
    extraDays: extra,
    preset,
    presetKey,
  };
}

function buildPlanFromPreset(presetKey, days, prefs, options = {}) {
  const { assumedDays = false, requestedDays = null, originLabel = null, warnings = [] } = options;
  const picked = pickPresetBlocks(presetKey, days);
  const blocks = picked.blockKeys.map((key) => BLOCK_BY_KEY.get(key)).filter(Boolean);
  const flexDays = [];
  for (let i = 0; i < picked.extraDays; i += 1) {
    const last = blocks[blocks.length - 1];
    flexDays.push(makeFlexBlock(last?.city || 'taiyuan', i + 1));
  }
  if (picked.extraDays > 0) {
    warnings.push(`这条线的基础版本排到 ${picked.blockKeys.length} 天，多出的 ${picked.extraDays} 天留作机动。`);
  }
  return planFromBlocks(blocks, {
    seed: createPlanSeed(`preset:${presetKey}`, days, requestedDays, assumedDays, warnings),
    presetKey,
    presetMeta: picked.preset,
    originLabel,
    prefs,
    targetDays: days,
    originalDays: requestedDays,
    assumedDays,
    adjusted: false,
    warnings,
    flexDays,
    extraDayCount: picked.extraDays,
  });
}

/**
 * 计算一个有具体城市/景点诉求的路线。
 * 关键约束：先保证点名景点有对应的日块，再按“用户理想天数”和城市权重补足天数。
 */
function buildCustomPlan(options) {
  const {
    cityKeys = [],
    attractionIds = [],
    days = null,
    requestedDays = null,
    prefs = {},
    originLabel = null,
    originKey = null,
    explicitSequence = false,
    warnings = [],
  } = options;

  const mustIds = Array.from(new Set(attractionIds)).filter((id) => getAttraction(id));
  const mustAttrs = mustIds.map(getAttraction);
  const cities = cityKeys.slice().filter((key) => getCity(key));
  for (const attr of mustAttrs) {
    if (!cities.includes(attr.city)) cities.push(attr.city);
  }
  if (!cities.length) return null;

  // 如果没有显式顺序，就按地理顺序（自北向南）排，减少折返。
  const orderedCities = [...cities];
  if (!explicitSequence) {
    orderedCities.sort((a, b) => (CITY_ORDER_INDEX.get(a) ?? 99) - (CITY_ORDER_INDEX.get(b) ?? 99));
  }

  const stateByCity = orderedCities.map((key, order) => {
    const blocks = (CITY_BLOCKS[key] || []).map((blockKey) => BLOCK_BY_KEY.get(blockKey)).filter(Boolean);
    return {
      key,
      order,
      blocks,
      customBlocks: [],
      required: new Map(),
      days: 0,
      baseDays: 0,
      capacities: 0,
      ideal: CITY_IDEAL.get(key) || 2,
      priority: CITY_PRIORITY[key] || 1,
    };
  });
  const stateByKey = new Map(stateByCity.map((state) => [state.key, state]));

  // 1. 点名景点 → 分配日块
  const unmatched = [];
  for (const attr of mustAttrs) {
    const state = stateByKey.get(attr.city);
    if (!state) continue;
    const curated = state.blocks.find((block) => (block.attractions || []).includes(attr.id));
    if (curated) {
      state.required.set(curated.key, curated);
    } else {
      unmatched.push(attr);
    }
  }
  // 模板未覆盖的小众景点，按城市生成兜底日。
  const unmatchedByCity = new Map();
  for (const attr of unmatched) {
    if (!unmatchedByCity.has(attr.city)) unmatchedByCity.set(attr.city, []);
    unmatchedByCity.get(attr.city).push(attr);
  }
  for (const state of stateByCity) {
    const items = unmatchedByCity.get(state.key) || [];
    for (let i = 0; i < items.length; i += 2) {
      const fallback = makeFallbackBlock(state.key, items.slice(i, i + 2).map((item) => item.id), state.customBlocks.length + 1);
      if (fallback) {
        state.customBlocks.push(fallback);
        state.required.set(fallback.key, fallback);
      }
    }
    state.capacities = state.blocks.length + state.customBlocks.length;
    state.baseDays = Math.max(1, state.required.size);
    state.days = state.baseDays;
  }

  // 2. 天数目标
  const baseTotal = stateByCity.reduce((sum, state) => sum + state.baseDays, 0);
  let targetDays;
  let adjusted = false;
  if (days == null) {
    targetDays = stateByCity.reduce(
      (sum, state) => sum + Math.max(state.baseDays, Math.min(state.ideal, state.capacities)),
      0,
    );
    // 单城未指定天数时，尊重理想天数的同时优先凑到“最少 2 天”。
    if (stateByCity.length === 1) {
      targetDays = Math.max(targetDays, Math.min(2, Math.max(stateByCity[0].capacities, 1)));
    }
  } else {
    targetDays = Math.max(days, baseTotal);
    if (targetDays > days) {
      adjusted = true;
      warnings.push(`你提到的地点至少需要 ${baseTotal} 天；硬排成 ${days} 天会一路赶车，我先给出 ${baseTotal} 天的可执行版本。`);
    }
  }

  // 3. 补足的天数如何分配
  let extra = targetDays - baseTotal;
  while (extra > 0) {
    const candidates = stateByCity.filter((state) => state.days < state.capacities);
    if (!candidates.length) break;
    candidates.sort((a, b) => {
      const deficitA = Math.max(0, a.ideal - a.days);
      const deficitB = Math.max(0, b.ideal - b.days);
      return deficitB - deficitA || b.priority - a.priority || a.order - b.order;
    });
    candidates[0].days += 1;
    extra -= 1;
  }
  const flexCount = extra;

  // 4. 为每个城市选出具体日块：点名的优先，其余按默认顺序补
  const selectedBlocks = [];
  for (const state of stateByCity) {
    const requiredBlocks = Array.from(state.required.values());
    const selected = new Map(requiredBlocks.map((block) => [block.key, block]));
    const fillers = [...state.blocks, ...state.customBlocks];
    for (const block of fillers) {
      if (selected.size >= state.days) break;
      if (!selected.has(block.key)) selected.set(block.key, block);
    }
    const ordered = Array.from(selected.values()).sort((a, b) => {
      const ai = state.blocks.indexOf(a);
      const bi = state.blocks.indexOf(b);
      const aCustom = ai === -1 ? 999 : ai;
      const bCustom = bi === -1 ? 999 : bi;
      return aCustom - bCustom;
    });
    selectedBlocks.push(...ordered);
  }

  // 5. 容量用完后，剩余天数 → 留在最后一座城市的机动日
  const flexDays = [];
  if (flexCount > 0) {
    const lastCity = stateByCity[stateByCity.length - 1];
    for (let i = 0; i < flexCount; i += 1) {
      flexDays.push(makeFlexBlock(lastCity.key, i + 1));
      warnings.push('其中有机动日用于慢游/补漏，可按体力替换成附近点位。');
      break;
    }
    // 上面的 warning 只加一次；其余日子只追加日块。
    for (let i = 1; i < flexCount; i += 1) flexDays.push(makeFlexBlock(lastCity.key, i + 1));
  }

  const routeLabels = [];
  for (const block of [...selectedBlocks, ...flexDays]) {
    if (block && block.label && !routeLabels.includes(block.label)) routeLabels.push(block.label);
  }
  const presetMeta = routeLabels.length
    ? {
        name: `${routeLabels.join('·')}线`,
        subtitle: '按你想去的地方，尽量少折返地排在一起。',
        idealFor:
          prefs.family || prefs.relaxed
            ? '带父母/亲子 · 慢节奏'
            : prefs.tight
              ? '紧凑打卡 · 时间有限'
              : prefs.interests?.ancient
                ? '古建爱好者 · 山西深度'
                : '山西定制路线',
      }
    : null;
  const finalDays = stateByCity.reduce((sum, state) => sum + state.days, 0) + flexDays.length;
  const actualExtra = finalDays - baseTotal;
  const seed = createPlanSeed('custom', finalDays, requestedDays != null ? requestedDays : days, days == null, warnings);
  return planFromBlocks(selectedBlocks, {
    seed,
    presetKey: null,
    presetMeta,
    originLabel,
    prefs,
    targetDays: finalDays,
    originalDays: requestedDays != null ? requestedDays : days,
    assumedDays: days == null,
    adjusted,
    warnings,
    flexDays,
    extraDayCount: flexDays.length,
  });
}

/**
 * 对外统一入口：有计划参数就用参数，否则按意图选模板或定制线。
 */
function buildPlan(options) {
  const {
    days = null,
    cityKeys = [],
    attractionIds = [],
    prefs = {},
    originLabel = null,
    originKey = null,
    explicitSequence = false,
    assumedDays = false,
    requestedDays = null,
  } = options || {};

  const warnings = [];
  let targetDays = requestedDays != null ? requestedDays : days;
  const cleanedCityKeys = Array.from(new Set(cityKeys)).filter(Boolean);
  const cleanedAttractionIds = Array.from(new Set(attractionIds)).filter(Boolean);

  // 点名了具体城市/景点：走定制路线。
  if (cleanedCityKeys.length || cleanedAttractionIds.length) {
    // 只提“五台山”这种既像城市又像景点的情况时，仍归到忻州定制线。
    const customOptions = {
      cityKeys: cleanedCityKeys,
      attractionIds: cleanedAttractionIds,
      days: targetDays,
      requestedDays: requestedDays != null ? requestedDays : days,
      prefs,
      originLabel,
      originKey,
      explicitSequence,
      warnings,
    };
    if (targetDays == null) {
      return buildCustomPlan(customOptions);
    }
    return buildCustomPlan(customOptions);
  }

  // 没点名城市/景点：根据天数和偏好选模板。
  if (targetDays == null) {
    targetDays = 5;
  }
  const presetKey = choosePresetKey(targetDays, prefs);
  return buildPlanFromPreset(presetKey, targetDays, prefs, {
    assumedDays,
    requestedDays,
    originLabel,
    warnings,
  });
}

function getBlock(key) {
  return BLOCK_BY_KEY.get(key) || null;
}

function blocksForCity(cityKey) {
  return (CITY_BLOCKS[cityKey] || []).map((key) => BLOCK_BY_KEY.get(key)).filter(Boolean);
}

function planAttractionIds(plan) {
  const ids = [];
  for (const day of plan?.itinerary || []) {
    for (const id of day.attractionIds || []) {
      if (!ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

function planAttractionNames(plan) {
  return planAttractionIds(plan).map(attractionName);
}

module.exports = {
  DAY_BLOCKS,
  BLOCK_BY_KEY,
  CITY_BLOCKS,
  PRESETS,
  TRANSPORT_HINTS,
  parseChineseNumber,
  parseDays,
  detectPreferences,
  choosePresetKey,
  getTransportHint,
  makeFallbackBlock,
  makeFlexBlock,
  planFromBlocks,
  buildPlanFromPreset,
  buildCustomPlan,
  buildPlan,
  blocksForCity,
  planAttractionIds,
  planAttractionNames,
  getBlock,
};
