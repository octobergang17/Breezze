import {test,expect} from "@playwright/test";

// The web server in playwright.config points to this reserved test origin.
// The real Supabase SDK makes the requests. No mail is sent by this fixture.
test("verify a copied email link, back up, restore and sign out through Profile",async({page})=>{
  const origin="https://fixture.breezze.invalid";
  const user={id:"cdcc8d06-7ba2-433a-8a6f-7510b1ea38aa",email:"listener@example.invalid",
    aud:"authenticated",role:"authenticated",app_metadata:{provider:"email"},user_metadata:{},
    created_at:"2026-01-01T00:00:00Z"};
  const encode=data=>Buffer.from(JSON.stringify(data)).toString("base64url");
  const exp=Math.floor(Date.now()/1000)+3600;
  const jwt=[encode({alg:"HS256",typ:"JWT"}),encode({sub:user.id,email:user.email,role:user.role,exp}),"Zml4dHVyZQ"].join(".");
  const session={access_token:jwt,refresh_token:"fixture-only",expires_in:3600,expires_at:exp,token_type:"bearer",user};
  let document, sends=0, verifications=0, userChecks=0, reads=0;
  await page.route("**/api/**",route=>new URL(route.request().url()).pathname.startsWith("/api/")?
    route.fulfill({json:[]}):route.continue());
  await page.route(origin+"/**",async route=>{
    const request=route.request(), path=new URL(request.url()).pathname;
    if(path==="/auth/v1/otp"){expect(request.postDataJSON().email).toBe(user.email);sends++;return route.fulfill({json:{}});}
    if(path==="/auth/v1/verify"){expect(request.postDataJSON().token_hash).toBe("fixture_hash_1234567890123456789");verifications++;return route.fulfill({json:session});}
    if(path==="/auth/v1/user"){expect(request.headers().authorization).toBe("Bearer "+jwt);userChecks++;return route.fulfill({json:user});}
    if(path==="/auth/v1/logout")return route.fulfill({status:204});
    if(path==="/rest/v1/breezze_library_snapshots"){
      expect(request.headers().authorization).toBe("Bearer "+jwt);
      if(request.method()==="POST"){const row=request.postDataJSON();expect(row.user_id).toBe(user.id);
        document=row.document;return route.fulfill({status:201,body:""});}
      if(request.method()==="GET"){expect(new URL(request.url()).searchParams.get("user_id")).toBe("eq."+user.id);
        reads++;return route.fulfill({json:request.headers().accept?.includes("vnd.pgrst.object")?{document}:[{document}]});}
    }
    throw new Error("Unexpected fixture endpoint "+path);
  });
  await page.goto("/");
  await page.getByRole("button",{name:"Explore everything"}).click();
  const profile=page.getByRole("button",{name:"Open profile and settings"});
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Cloud account",exact:true}).click();
  await page.getByLabel("Email address",{exact:true}).fill(user.email);
  await page.getByRole("button",{name:"Send sign-in email"}).click();
  await expect.poll(()=>sends).toBe(1);
  await page.getByLabel("Verification link or code from your email").fill(origin+"/auth/v1/verify?token=fixture_hash_1234567890123456789&type=magiclink");
  await page.getByRole("button",{name:"Verify and sign in"}).click();
  await expect(page.getByText("Signed in to Breezze cloud")).toBeVisible();
  expect(verifications).toBe(1);
  page.on("dialog",d=>d.accept());
  await page.getByRole("button",{name:"Upload this device's library"}).click();
  await expect.poll(()=>document?.version).toBe(2);
  document.profiles[0].name="Restored listener";
  await page.getByRole("button",{name:"Restore cloud library"}).click();
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("breezze.v8.local-accounts")).profiles[0].name)).toBe("Restored listener");
  expect(reads).toBe(1);
  expect(userChecks).toBeGreaterThanOrEqual(2);
  await profile.click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Cloud account",exact:true}).click();
  await page.getByRole("button",{name:"Sign out on this device"}).click();
  await expect(page.getByRole("button",{name:"Send sign-in email"})).toBeVisible();

  // Open the provider return URL in a fresh tab, as an email client would.
  const fresh=await page.context().newPage();
  await fresh.route(origin+"/auth/v1/user",route=>route.fulfill({json:user}));
  await fresh.goto("/#"+new URLSearchParams({access_token:jwt,refresh_token:"fixture-return",
    token_type:"bearer",expires_in:"3600",type:"magiclink"}));
  await expect(fresh.getByText("Signed in to Breezze cloud")).toBeVisible();
  expect(new URL(fresh.url()).hash).toBe("");
  await fresh.reload();
  await fresh.getByRole("button",{name:"Open profile and settings"}).click();
  await fresh.getByRole("navigation",{name:"Settings sections"}).getByRole("button",{name:"Cloud account",exact:true}).click();
  await expect(fresh.getByText("Signed in to Breezze cloud")).toBeVisible();
});
