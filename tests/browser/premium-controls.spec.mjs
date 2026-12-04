import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";

test("every registered interface SVG decodes at its intended dimensions",async({page})=>{
  const source=readFileSync("src/ui/icons.ts","utf8");
  const names=JSON.parse(source.match(/export const iconNames = (\[[\s\S]*?\]) as const;/)[1]);
  await page.route("**/api/**",route=>route.fulfill({json:[]}));
  await page.goto("/");
  const result=await page.evaluate(async(names)=>{
    return Promise.all(names.map(async(name)=>{
      const image=new Image();
      image.src="/icons/"+name+".svg";
      try{await image.decode();return {name,width:image.naturalWidth,height:image.naturalHeight};}
      catch{return {name,width:0,height:0};}
    }));
  },names);
  expect(result).toHaveLength(75);
  expect(result.filter(icon=>icon.width!==24||icon.height!==24)).toEqual([]);
});
