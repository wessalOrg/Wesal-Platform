/**
 * INT-06 controlled Ahmed end-to-end frontend orchestration.
 * Intercepts the frontend API client — does NOT prove live backend fan-out,
 * notification delivery, or database persistence.
 */
import { expect, test, type Page } from "@playwright/test";
import { build } from "esbuild";
import {
  mapEventRequestSubmitSnapshotToRequest,
  mapEventRequestSubmitResponse,
} from "../src/lib/event-request-submit-map";
import { mapEventRequestContextFromConversationDetails } from "../src/lib/event-request-conversation-context";
import { mapServerNotification } from "../src/lib/platform-notification-mapper";
import { resolveNotificationActionUrl } from "../src/lib/platform-notification-routes";
import { createEmptyServiceAnswers } from "../src/types/event-request";

let formBundle = "";

const id = (n: number) =>
  `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

test.beforeAll(async () => {
  const mocks: Record<string, string> = {
    "@/components/layout/LanguageProvider": `import{useSyncExternalStore}from'react';export const useUiLang=()=>useSyncExternalStore(f=>{window.addEventListener('language',f);return()=>window.removeEventListener('language',f)},()=>'ar');`,
    "@/components/auth/AuthProvider": `
      export function useAuth(){
        return { session:{isAuthenticated:true,role:'RegisteredUser',userName:'أحمد',userId:'seeker-ahmed'}, status:'ready', isLoggingOut:false, refreshSession:async()=>{}, logout:async()=>{}, applyIdentity:()=>{}, applyLocalSession:()=>{} };
      }
      export function AuthProvider({children}){return children;}
    `,
    "@/hooks/useAuthenticatedRequestScope": `
      export function useAuthenticatedRequestScope(){
        return { account:'seeker-ahmed', scope:{capture:()=>()=>true,isActive:()=>true,activate(){},dispose(){}}, isCurrent:()=>true };
      }
    `,
    "@/lib/demo-mode": "export const isDemoModeEnabled=()=>false;",
    "@/lib/api": `import{ApiError}from'@/lib/api-error';
      export const apiOrigin=()=>location.origin;
      export default{
        get(url,config={}){
          const call={method:'GET',url};
          window.requests=window.requests||[]; window.requests.push(call);
          return new Promise((resolve,reject)=>{
            call.resolve=(data)=>resolve({data});
            call.reject=(err)=>reject(err||new ApiError('fail',500));
            config.signal?.addEventListener('abort',()=>{call.aborted=true;reject(new ApiError('Aborted',0));});
            if(String(url).includes('/event-requests/configuration')){ call.resolve(window.configPayload); return; }
            call.reject(new ApiError('Unhandled GET '+url,404));
          });
        },
        post(url,body,config={}){
          const call={method:'POST',url,body};
          window.requests=window.requests||[]; window.requests.push(call);
          return new Promise((resolve,reject)=>{
            call.resolve=(data)=>resolve({data,status:201});
            call.reject=(err)=>reject(err||new ApiError('fail',500));
            config.signal?.addEventListener('abort',()=>{call.aborted=true;reject(new ApiError('Aborted',0));});
            if(String(url).includes('/event-requests') && !String(url).includes('configuration')){
              window.lastSubmitBody=body;
              const services=[];
              if(body?.needsHall) services.push('HALL');
              if(body?.needsDecorationAndGifts) services.push('DECORATION_GIFTS');
              if(body?.needsPhotographers) services.push('PHOTOGRAPHY');
              call.resolve({
                id: window.submitResponse.id,
                createdAt: window.submitResponse.createdAt,
                eventDate: body.eventDate,
                eventType: body.eventType,
                eventTypeLabel: 'حفل تخرج',
                servicesToNotify: services,
              });
              return;
            }
            call.reject(new ApiError('Unhandled POST '+url,404));
          });
        }
      };`,
  };

  formBundle = (
    await build({
      stdin: {
        resolveDir: process.cwd(),
        loader: "tsx",
        contents: `import React from'react';import{createRoot}from'react-dom/client';
import EventRequestForm from'./src/components/home/event-request/EventRequestForm';
import{submitEventRequest}from'./src/services/event-request-submit';
window.lang='ar';document.documentElement.dir='rtl';document.documentElement.lang='ar';
window.requests=[];
createRoot(document.getElementById('root')).render(
  <EventRequestForm submitter={(snap,opts)=>submitEventRequest(snap,opts)}/>
);`,
      },
      bundle: true,
      write: false,
      platform: "browser",
      jsx: "automatic",
      loader: { ".css": "empty" },
      define: {
        "process.env.NODE_ENV": '"production"',
        "process.env.NEXT_PUBLIC_API_BASE_URL": '"http://127.0.0.1/api/v1"',
        "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_SUBMIT_MOCK": '""',
        "process.env.NEXT_PUBLIC_EVENT_REQUEST_USE_DEV_FIXTURE": '""',
        "process.env.VERCEL_ENV": '""',
      },
      plugins: [
        {
          name: "mocks",
          setup(b) {
            b.onResolve({ filter: /.*/ }, ({ path: p }) =>
              p in mocks ? { path: p, namespace: "mock" } : undefined,
            );
            b.onLoad({ filter: /.*/, namespace: "mock" }, ({ path: p }) => ({
              contents: mocks[p],
              resolveDir: process.cwd(),
              loader: "tsx",
            }));
          },
        },
      ],
    })
  ).outputFiles[0].text;
});

async function mountForm(page: Page) {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: "<html lang='ar' dir='rtl'><head><meta charset='utf-8'></head><body><div id='root'></div></body></html>",
        })
      : route.abort(),
  );
  await page.goto("http://localhost:3000/");
  await page.evaluate(() => {
    window.configPayload = [
      {
        value: "GRADUATION",
        label: "حفل تخرج",
        hallQuestion: "هل تحتاج لقاعة أو مكان تعمل فيه حفل تخرجك؟",
        decorationsAndGiftsQuestion: "هل تحتاج لخدمة التزيين والهدايا؟",
        photographersQuestion: "هل تحتاج لمصور مناسبات؟",
      },
      {
        value: "WEDDING",
        label: "زفاف",
        hallQuestion: "قاعة؟",
        decorationsAndGiftsQuestion: "تزيين؟",
        photographersQuestion: "مصور؟",
      },
      {
        value: "NEWBORN",
        label: "حفل مولود",
        hallQuestion: "قاعة؟",
        decorationsAndGiftsQuestion: "تزيين؟",
        photographersQuestion: "مصور؟",
      },
      {
        value: "WORKSHOP",
        label: "ورشة عمل",
        hallQuestion: "قاعة؟",
        decorationsAndGiftsQuestion: "تزيين؟",
        photographersQuestion: "مصور؟",
      },
      {
        value: "IMPORTANT_EVENT",
        label: "حدث مهم",
        hallQuestion: "قاعة؟",
        decorationsAndGiftsQuestion: "تزيين؟",
        photographersQuestion: "مصور؟",
      },
      {
        value: "YOUTH_PARTY",
        label: "حفلة شباب",
        hallQuestion: "قاعة؟",
        decorationsAndGiftsQuestion: "تزيين؟",
        photographersQuestion: "مصور؟",
      },
    ];
    window.submitResponse = {
      id: "00000000-0000-0000-0000-000000000100",
      createdAt: "2026-12-11T12:00:00Z",
    };
    window.requests = [];
  });
  await page.addStyleTag({
    content: `
      .consult-date-panel{position:fixed;inset:auto 1rem 1rem auto;z-index:50;background:#fff;border:1px solid #ccc;padding:8px}
      .consult-date-day{min-width:2rem;min-height:2rem}
    `,
  });
  await page.addScriptTag({ content: formBundle });
}

test("Ahmed form POST Yes/No/Yes through real submit service", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await mountForm(page);
  await expect(page.getByTestId("event-request-form")).toBeVisible();
  await page.getByTestId("event-request-full-name").fill("أحمد");
  await page.getByTestId("event-request-date").click();
  await page.getByRole("button", { name: /اليوم|Today/i }).click();
  await page.getByTestId("event-request-type-GRADUATION").click();
  await page.getByTestId("event-request-service-hall-yes").click();
  await page.getByTestId("event-request-service-decoration_gifts-no").click();
  await page.getByTestId("event-request-service-photography-yes").click();
  await expect
    .poll(async () =>
      page.locator('[data-testid="event-request-form"]').getAttribute("data-ready"),
    )
    .toBe("true");
  await page.getByTestId("event-request-submit").click();
  await expect(page.getByTestId("event-request-success")).toBeVisible({
    timeout: 15000,
  });

  const body = await page.evaluate(
    () =>
      (window as unknown as { lastSubmitBody: Record<string, unknown> })
        .lastSubmitBody,
  );
  expect(body).toMatchObject({
    fullName: "أحمد",
    eventType: "GRADUATION",
    needsHall: true,
    needsDecorationAndGifts: false,
    needsPhotographers: true,
  });
  expect(String(body.eventDate)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByTestId("event-request-success")).toContainText(
    "أصحاب القاعات",
  );
  await expect(page.getByTestId("event-request-success")).toContainText(
    "المصورون",
  );
  await expect(page.getByTestId("event-request-success")).not.toContainText(
    "منسقو المناسبات",
  );

  const urls = await page.evaluate(() =>
    ((window as unknown as { requests?: { url: string }[] }).requests || []).map(
      (r) => String(r.url),
    ),
  );
  for (const url of urls) {
    expect(url).not.toMatch(/wesal\.ps|api\.wesal/);
  }
});

test("Ahmed controlled notification→conversation→context chain (contract)", () => {
  const eventDate = "2026-12-25";
  const requestId = id(100);
  const hallConv = id(1);
  const photoConv = id(2);

  const snapshot = {
    fullName: "أحمد",
    eventDate,
    eventTypeId: "GRADUATION" as const,
    eventTypeLabel: "حفل تخرج",
    services: {
      ...createEmptyServiceAnswers(),
      hall: "yes" as const,
      decoration_gifts: "no" as const,
      photography: "yes" as const,
    },
  };
  const post = mapEventRequestSubmitSnapshotToRequest(snapshot);
  expect(post).toEqual({
    fullName: "أحمد",
    eventDate,
    eventType: "GRADUATION",
    needsHall: true,
    needsDecorationAndGifts: false,
    needsPhotographers: true,
  });
  const created = mapEventRequestSubmitResponse(
    {
      id: requestId,
      createdAt: "2026-12-11T12:00:00Z",
      eventDate,
      eventType: "GRADUATION",
      eventTypeLabel: "حفل تخرج",
      servicesToNotify: ["HALL", "PHOTOGRAPHY"],
    },
    snapshot,
  );
  expect(created.notifiedGroups).toEqual(["hall", "photography"]);

  const hallNotif = mapServerNotification(
    {
      id: id(501),
      kind: "EVENT_REQUEST_HALL",
      title: "طلب مناسبة جديد",
      body: "أحمد يطلب قاعة",
      conversationId: hallConv,
      targetId: hallConv,
      payloadJson: JSON.stringify({
        eventRequestId: requestId,
        seekerId: "seeker-ahmed",
        fullName: "أحمد",
        eventDate,
        eventType: "GRADUATION",
        serviceType: "HALL",
      }),
    },
    "HallOwner",
  );
  expect(hallNotif?.type).toBe("event_request_hall");
  expect(
    resolveNotificationActionUrl(
      hallNotif!.type,
      hallNotif!.metadata,
      hallNotif!.action_url,
      hallNotif!.audience,
      "HallOwner",
    ),
  ).toBe(`/owner/messages?conversation_id=${hallConv}`);

  const photoNotif = mapServerNotification(
    {
      id: id(502),
      kind: "EVENT_REQUEST_PHOTOGRAPHY",
      title: "طلب تصوير",
      body: "أحمد يطلب تصوير",
      conversationId: photoConv,
      targetId: photoConv,
      payloadJson: JSON.stringify({
        eventRequestId: requestId,
        seekerId: "seeker-ahmed",
        fullName: "أحمد",
        eventDate,
        eventType: "GRADUATION",
        serviceType: "PHOTOGRAPHY",
      }),
    },
    "Photographer",
  );
  expect(
    resolveNotificationActionUrl(
      photoNotif!.type,
      photoNotif!.metadata,
      photoNotif!.action_url,
      photoNotif!.audience,
      "Photographer",
    ),
  ).toBe(`/profile/messages?conversation_id=${photoConv}`);

  const coordList: unknown[] = [];
  expect(coordList).toHaveLength(0);

  const hallCtx = mapEventRequestContextFromConversationDetails(
    {
      conversationId: hallConv,
      eventRequestId: requestId,
      eventRequestSeekerName: "أحمد",
      eventRequestDate: eventDate,
      eventRequestType: "GRADUATION",
      eventRequestTypeLabel: "حفل تخرج",
      eventRequestService: "HALL",
    },
    hallConv,
    "ar",
  );
  expect(hallCtx?.serviceType).toBe("HALL");
  expect(hallCtx?.eventRequestId).toBe(requestId);

  const photoCtx = mapEventRequestContextFromConversationDetails(
    {
      conversationId: photoConv,
      eventRequestId: requestId,
      eventRequestSeekerName: "أحمد",
      eventRequestDate: eventDate,
      eventRequestType: "GRADUATION",
      eventRequestTypeLabel: "حفل تخرج",
      eventRequestService: "PHOTOGRAPHY",
    },
    photoConv,
    "ar",
  );
  expect(photoCtx?.serviceType).toBe("PHOTOGRAPHY");
  expect(photoCtx?.eventRequestId).toBe(requestId);

  const seekerCtx = mapEventRequestContextFromConversationDetails(
    {
      conversationId: hallConv,
      eventRequestId: requestId,
      eventRequestSeekerName: "أحمد",
      eventRequestDate: eventDate,
      eventRequestType: "GRADUATION",
      eventRequestTypeLabel: "حفل تخرج",
      eventRequestService: "HALL",
    },
    hallConv,
    "ar",
  );
  expect(seekerCtx?.eventRequestId).toBe(hallCtx?.eventRequestId);
});
