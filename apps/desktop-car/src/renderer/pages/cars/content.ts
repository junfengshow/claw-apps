import electricHatchback from "./assets/electric-hatchback.jpg";
import electricSedan from "./assets/electric-sedan.jpg";
import electricSuv from "./assets/electric-suv.jpg";
import hybridSuv from "./assets/hybrid-suv.jpg";
import mountainRoad from "./assets/mountain-road.jpg";

type CarDiscoverVehicle = {
  name: string;
  brand: string;
  budget: string;
  body: string;
  power: string;
  image: string;
  href: string;
};

type CarDiscoverContent = {
  hero: { title: string; description: string; image: string };
  vehicles: readonly CarDiscoverVehicle[];
  guides: readonly { topic: string; title: string; summary: string }[];
  newsHref: string;
  vehicleNote?: string;
};

// 汽车助手在这里维护收录车型、预算分档和购车指南。配置和报价由车型链接提供。
export const carDiscoverContent: CarDiscoverContent = {
  hero: {
    title: "找到适合你的车",
    description: "从预算和用车场景出发，缩小选车范围。",
    image: mountainRoad,
  },
  vehicles: [
    {
      name: "Model Y",
      brand: "特斯拉",
      budget: "25 万级",
      body: "SUV",
      power: "纯电",
      image: electricSuv,
      href: "https://www.dongchedi.com/auto/series/4363",
    },
    {
      name: "小米 SU7",
      brand: "小米汽车",
      budget: "20 万级",
      body: "轿车",
      power: "纯电",
      image: electricSedan,
      href: "https://www.dongchedi.com/auto/series/6187",
    },
    {
      name: "宋 PLUS DM",
      brand: "比亚迪",
      budget: "15 万级",
      body: "SUV",
      power: "插混",
      image: hybridSuv,
      href: "https://www.dongchedi.com/auto/series/4865",
    },
    {
      name: "海豚",
      brand: "比亚迪",
      budget: "10 万级",
      body: "两厢车",
      power: "纯电",
      image: electricHatchback,
      href: "https://www.dongchedi.com/auto/series/5008",
    },
  ],
  guides: [
    {
      topic: "能源选择",
      title: "纯电和插混怎么选？",
      summary:
        "先确认家里或公司能否稳定充电，再看每月有几次跨城出行。看纯电车时确认常跑路线上有哪些充电站，看插混车时把亏电油耗也列入比较。",
    },
    {
      topic: "购车预算",
      title: "落地价要算进哪些费用？",
      summary:
        "把车价、税费、保险、上牌和选装列成明细。如果打算贷款，把首付、每月还款金额和总利息一起比较。",
    },
    {
      topic: "到店试驾",
      title: "试驾时重点看什么？",
      summary:
        "带上经常同乘的家人，试一次停车、掉头和过减速带，感受视野与乘坐舒适度。需要装儿童座椅或大件行李时，到店量一下空间。",
    },
  ],
  newsHref: "https://www.dongchedi.com/news",
  vehicleNote: "车辆配图为示意，预算分档供筛选参考。",
};
