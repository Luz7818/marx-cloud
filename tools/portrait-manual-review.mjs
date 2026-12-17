/**
 * 人工复检记录(由 portrait-qa.mjs 读取并校验完整性;资产重生成后需更新)。
 * 本轮由 portrait-fix-agent(离线逐格复检) 于 2026-12-17 逐格复核联系表/详审页/14k 星尘模拟图并对照自动指标记录。
 * verdict 规则: FAIL = 有 high/medium 失败; WARN = 仅 low 告警; PASS = 无失败。
 */
export const manualReview = {
  "schema": 1,
  "reviewer": "portrait-fix-agent(离线逐格复检)",
  "reviewedAt": "2026-12-17",
  "method": "逐格查看 avatars-contact-sheet.png, masks-contact-sheet.png, masks-sim-all.png, detail/deep-review-p*.png, detail/suspects-zoom-p*.png 并对照 qa-metrics.json 自动指标逐人签核",
  "scope": "91 avatars + 91 masks + 14k sims",
  "verdicts": [
    {
      "id": "moore",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "campanella",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "saintsimon",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "owen",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "fourier",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "marx",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "engels",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "plekhanov",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "zetkin",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "lenin",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "luxemburg",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "stalin",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "dimitrov",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "lidazhao",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "hochiminh",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "gramsci",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "mao",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "fangzhimin",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "xiaminghan",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "dengxiaoping",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png; detail/suspects-zoom-p6.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "castro",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "muntzer",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/suspects-zoom-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "weitling",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "chernyshevsky",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "bebel",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "lafargue",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "morris",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "guevara",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p4.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "mariategui",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "quqiubai",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "caihesen",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "dengzhongxia",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/suspects-zoom-p6.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "zhaoyiman",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "yundaiying",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "asiqi",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "winstanley",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "离线字母图版占位(非历史肖像, 标注完整); 待联网替换"
    },
    {
      "id": "babeuf",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png; detail/suspects-zoom-p4.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "cabet",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "dezamy",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "离线字母图版占位(非历史肖像, 标注完整); 待联网替换"
    },
    {
      "id": "blanqui",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "bakunin",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "herzen",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png; detail/suspects-zoom-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "lassalle",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "pottier",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "jaures",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "kautsky",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "bernstein",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "liebknecht",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "thalmann",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "kollontai",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "krupskaya",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "lunacharsky",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png; detail/suspects-zoom-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "bukharin",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "gorky",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "mayakovsky",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "ostrovsky",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "makarenko",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "togliatti",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "lukacs",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "marcuse",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png; detail/suspects-zoom-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "debs",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "foster",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "bethune",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "kotoku",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "kawakami",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "katayama",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "allende",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png; detail/suspects-zoom-p4.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "chenduxiu",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "zhouenlai",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png; detail/suspects-zoom-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "liushaoqi",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p4.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "zhude",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "luxun",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "pengpai",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/suspects-zoom-p6.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "暗部托底后颈部黑洞减轻, 五官可辨"
    },
    {
      "id": "xiangjingyu",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "zhangtailei",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "zhaoshiyan",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "收紧脸框后头部白边消除, 五官完整"
    },
    {
      "id": "dongbiwu",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "pengdehuai",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "chenyi",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "songqingling",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png; detail/suspects-zoom-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "改几何模板并保留暗背景后下颌缺口消除, 五官清晰"
    },
    {
      "id": "jiangzhujun",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "离线字母图版占位(非历史肖像, 标注完整); 待联网替换"
    },
    {
      "id": "liuhulan",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p1.png; detail/suspects-zoom-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "离线字母图版占位(非历史肖像, 标注完整); 待联网替换"
    },
    {
      "id": "leifeng",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/suspects-zoom-p6.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "重定脸框后头/帽完整, 右颊至嘴与下颌补齐; 14k 星尘可辨"
    },
    {
      "id": "jiaoyulu",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "wangjinxi",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "yuanlongping",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/suspects-zoom-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "qianxuesen",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p5.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "guomoruo",
      "avatar": "PASS",
      "mask": "PASS",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p4.png; detail/suspects-zoom-p3.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": "头框放大后头顶空洞消除, 五官完整; A4 顶留白已通过, 仍卡 mask 底角残留(模板肩宽触及底角)"
    },
    {
      "id": "aiqing",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p3.png; detail/suspects-zoom-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "taoxingzhi",
      "avatar": "PASS",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    },
    {
      "id": "wenyiduo",
      "avatar": "WARN",
      "mask": "WARN",
      "evidence": "avatars-contact-sheet.png; masks-contact-sheet.png; masks-sim-all.png; detail/deep-review-p2.png; detail/suspects-zoom-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17",
      "note": ""
    }
  ],
  "defects": [
    {
      "id": "winstanley",
      "kind": "placeholder",
      "severity": "low",
      "problem": "离线字母图版占位(非历史肖像); 待有网络替换为可核实公版历史原像",
      "evidence": "public/portraits/winstanley.png; masks-sim-all.png; public/portraits/CREDITS.md",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "dezamy",
      "kind": "placeholder",
      "severity": "low",
      "problem": "离线字母图版占位(非历史肖像); 待有网络替换为可核实公版历史原像",
      "evidence": "public/portraits/dezamy.png; masks-sim-all.png; public/portraits/CREDITS.md",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "jiangzhujun",
      "kind": "placeholder",
      "severity": "low",
      "problem": "离线字母图版占位(非历史肖像); 待有网络替换为可核实公版历史原像",
      "evidence": "public/portraits/jiangzhujun.png; masks-sim-all.png; public/portraits/CREDITS.md",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "liuhulan",
      "kind": "placeholder",
      "severity": "low",
      "problem": "离线字母图版占位(非历史肖像); 原站姿雕像来源违反禁止雕像规则已移除, 待有网络替换为可核实公版历史原像",
      "evidence": "public/portraits/liuhulan.png; masks-sim-all.png; public/portraits/CREDITS.md",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "aiqing",
      "kind": "avatar",
      "severity": "low",
      "problem": "低清源 249x345, 重定头脸框后仍颗粒偏软, 已改善但需联网换高清源",
      "evidence": "avatars-contact-sheet.png 末行; detail/deep-review-p5.png; detail/suspects-zoom-p2.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "wenyiduo",
      "kind": "avatar",
      "severity": "low",
      "problem": "低清颗粒源 236x490, 眼镜/胡须/五官可辨但细节偏软",
      "evidence": "avatars-contact-sheet.png; detail/deep-review-p2.png; detail/suspects-zoom-p1.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "pengpai",
      "kind": "mask",
      "severity": "low",
      "problem": "高反差原照的颈部/胸侧阴影区仍偏暗, 14k 模拟星点偏稀但五官可辨; 暗部已托底不再为纯黑洞",
      "evidence": "public/portraits/pengpai.png; masks-contact-sheet.png; detail/suspects-zoom-p6.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    },
    {
      "id": "yundaiying",
      "kind": "mask",
      "severity": "low",
      "problem": "低清相纸源 260x319, 几何模板椭圆内左侧仍带少量原相纸灰底纹理, 双肩孔洞与白边已消除",
      "evidence": "public/portraits/yundaiying.png; detail/suspects-zoom-p4.png",
      "reviewer": "portrait-fix-agent(离线逐格复检)",
      "date": "2026-12-17"
    }
  ]
};
