/**
 * 오늘의 안부 효도앱 ↔ 엄마·아빠 구글 캘린더 양방향 무료 연동 스크립트 (Google Apps Script)
 *
 * 사용 방법:
 * 1. https://script.google.com 접속 (엄마/아빠 구글 계정 로그인)
 * 2. [새 프로젝트] 클릭 → 기존 코드 모두 지우고 이 파일 내용을 그대로 붙여넣기
 * 3. 오른쪽 위 [배포] → [새 배포] → 유형: [웹 앱]
 *    - 다음 사용자 인증 정보로 실행: [나 (내 계정)]
 *    - 액세스 권한이 있는 사용자: [모든 사용자]
 * 4. [배포] 클릭 후 권한 허용 → 생성된 웹 앱 URL(https://script.google.com/macros/s/.../exec)을 복사해서 알려주세요!
 */

// 선택 사항: 보안을 강화하려면 원하는 비밀 문자열을 입력하고 앱 .env에도 동일하게 넣어주세요.
var SHARED_SECRET = "";

function jsonOutput_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function isAuthorized_(secret) {
  if (!SHARED_SECRET) return true;
  return secret === SHARED_SECRET;
}

function formatDateYmd_(date) {
  var y = date.getFullYear();
  var m = String(date.getMonth() + 1).padStart(2, "0");
  var d = String(date.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

function formatTimeHm_(date) {
  var h = String(date.getHours()).padStart(2, "0");
  var m = String(date.getMinutes()).padStart(2, "0");
  return h + ":" + m;
}

function inferCategory_(title) {
  var t = String(title || "");
  if (/인슐린/.test(t)) return "insulin";
  if (/병원|의원|치과|안과|정형외과|내과|검진|진료|약국/.test(t)) return "hospital";
  if (/약/.test(t)) return "medicine";
  return "general";
}

function doGet(e) {
  try {
    var token = e && e.parameter ? e.parameter.secret : "";
    if (!isAuthorized_(token)) {
      return jsonOutput_({ ok: false, error: "unauthorized" });
    }

    var cal = CalendarApp.getDefaultCalendar();
    var start = new Date();
    start.setDate(start.getDate() - 7);
    var end = new Date();
    end.setDate(end.getDate() + 60);

    var events = cal.getEvents(start, end);
    var items = events.map(function (ev) {
      var st = ev.getStartTime();
      var allDay = ev.isAllDayEvent();
      var title = ev.getTitle() || "일정";
      return {
        id: "gcal-" + ev.getId(),
        googleEventId: ev.getId(),
        title: title,
        date: formatDateYmd_(st),
        time: allDay ? null : formatTimeHm_(st),
        category: inferCategory_(title),
        done: false,
      };
    });

    return jsonOutput_({ ok: true, events: items });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  try {
    var raw = e && e.postData ? e.postData.contents : "{}";
    var data = JSON.parse(raw);
    if (!isAuthorized_(data.secret)) {
      return jsonOutput_({ ok: false, error: "unauthorized" });
    }

    var cal = CalendarApp.getDefaultCalendar();
    var action = data.action || "add";

    if (action === "delete" && data.title && data.date) {
      var parts = data.date.split("-");
      var dayStart = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 0, 0, 0);
      var dayEnd = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 23, 59, 59);
      var matches = cal.getEvents(dayStart, dayEnd);
      var deleted = 0;
      for (var i = 0; i < matches.length; i++) {
        if (matches[i].getTitle() === data.title) {
          matches[i].deleteEvent();
          deleted += 1;
        }
      }
      return jsonOutput_({ ok: true, deleted: deleted });
    }

    if (action === "add" && data.title && data.date) {
      var dParts = data.date.split("-");
      var year = Number(dParts[0]);
      var month = Number(dParts[1]) - 1;
      var day = Number(dParts[2]);
      var created;

      if (data.time) {
        var tParts = data.time.split(":");
        var startDt = new Date(year, month, day, Number(tParts[0]), Number(tParts[1]), 0);
        var endDt = new Date(startDt.getTime() + 60 * 60 * 1000);
        created = cal.createEvent(data.title, startDt, endDt, {
          description: "오늘의 안부 효도앱에서 자동 등록된 일정",
        });
      } else {
        var allDayDt = new Date(year, month, day);
        created = cal.createAllDayEvent(data.title, allDayDt, {
          description: "오늘의 안부 효도앱에서 자동 등록된 일정",
        });
      }

      return jsonOutput_({ ok: true, googleEventId: created.getId() });
    }

    return jsonOutput_({ ok: false, error: "invalid_payload" });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err) });
  }
}
