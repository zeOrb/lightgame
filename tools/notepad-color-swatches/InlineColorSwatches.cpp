#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <algorithm>
#include <string>

namespace {
struct NppData { HWND main, primary, secondary; };
struct FuncItem {
    wchar_t name[64];
    void (__cdecl *action)();
    int command;
    bool checked;
    void *shortcut;
};
enum : UINT {
    LineEnd = 2136, FirstVisible = 2152, GetLine = 2153, LineCount = 2154,
    PointX = 2164, PointY = 2165, LineStart = 2167, DocLine = 2221,
    MarginWidth = 2243, Margins = 2253, TextHeight = 2279,
    LineLength = 2350, VisibleLines = 2370, StyleBack = 2482
};
constexpr UINT_PTR SwatchSubclass = 1;
NppData npp{};
bool enabled = true;

LRESULT sci(HWND view, UINT message, WPARAM w = 0, LPARAM l = 0) {
    return SendMessageW(view, message, w, l);
}
int digit(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}
bool identifier(char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
        (c >= '0' && c <= '9') || c == '-' || c == '_';
}
COLORREF color(const char* hex, size_t length, COLORREF background) {
    const bool shortForm = length <= 4;
    const int count = length == 4 || length == 8 ? 4 : 3;
    int rgba[4] = {0, 0, 0, 255};
    for (int i = 0; i < count; ++i) {
        const char* p = hex + i * (shortForm ? 1 : 2);
        rgba[i] = shortForm ? 17 * digit(p[0]) : 16 * digit(p[0]) + digit(p[1]);
    }
    const int alpha = rgba[3];
    auto blend = [alpha](int fg, int bg) { return (fg * alpha + bg * (255 - alpha) + 127) / 255; };
    return RGB(blend(rgba[0], GetRValue(background)), blend(rgba[1], GetGValue(background)),
        blend(rgba[2], GetBValue(background)));
}

void paintSwatches(HWND view) {
    RECT area{};
    if (!GetClientRect(view, &area)) return;
    const auto height = sci(view, TextHeight, 0);
    if (height < 8) return;
    const auto side = std::clamp(height - 5, LRESULT{5}, LRESULT{13});
    int left = 0;
    for (auto i = sci(view, Margins); i > 0; --i) left += static_cast<int>(sci(view, MarginWidth, i - 1));
    const auto first = sci(view, FirstVisible);
    const auto last = first + sci(view, VisibleLines) + 1;
    const auto lineCount = sci(view, LineCount);
    const auto background = static_cast<COLORREF>(sci(view, StyleBack, 32));
    HDC dc = GetDC(view);
    if (!dc) return;
    const int saved = SaveDC(dc);
    if (!saved) { ReleaseDC(view, dc); return; }
    IntersectClipRect(dc, left, 0, area.right, area.bottom);
    const auto outline = static_cast<HBRUSH>(GetStockObject(GRAY_BRUSH));

    LRESULT previous = -1;
    std::string text;
    for (auto row = first; row <= last; ++row) {
        const auto line = sci(view, DocLine, row);
        if (line < 0 || line >= lineCount || line == previous) continue;
        previous = line;
        const auto start = sci(view, LineStart, line);
        const auto end = sci(view, LineEnd, line);
        const auto length = end - start;
        const auto bufferLength = sci(view, LineLength, line);
        if (length < 4 || bufferLength < length || bufferLength > 65536) continue;
        text.resize(static_cast<size_t>(bufferLength) + 1);
        sci(view, GetLine, line, reinterpret_cast<LPARAM>(text.data()));
        const auto endY = sci(view, PointY, 0, end);
        auto fallback = sci(view, PointX, 0, end) + 4;
        for (size_t i = 0, limit = static_cast<size_t>(length); i < limit; ++i) {
            if (text[i] != '#') continue;
            const size_t digits = i + 1;
            size_t after = digits;
            while (after < limit && digit(text[after]) >= 0) ++after;
            const size_t count = after - digits;
            if ((count != 3 && count != 4 && count != 6 && count != 8) ||
                (after < limit && identifier(text[after]))) continue;

            const auto token = start + static_cast<LRESULT>(i);
            const auto afterToken = start + static_cast<LRESULT>(after);
            const auto y = sci(view, PointY, 0, token);
            if (y < -height || y >= area.bottom || y != sci(view, PointY, 0, afterToken)) continue;
            auto x = sci(view, PointX, 0, afterToken) + 2;
            if (x < left || x >= area.right) continue;
            if (after < limit) {
                auto next = after;
                while (next < limit && (text[next] == ' ' || text[next] == '\t')) ++next;
                const auto nextToken = start + static_cast<LRESULT>(next);
                if (next == limit || sci(view, PointY, 0, nextToken) != y ||
                    sci(view, PointX, 0, nextToken) - x < side + 1) {
                    // No room beside the token: keep punctuation fully visible.
                    if (y != endY) continue;
                    x = fallback;
                    fallback += side + 3;
                }
            }
            if (x + side > area.right) continue;
            const auto top = y + (height - side) / 2;
            RECT square{static_cast<LONG>(x), static_cast<LONG>(top),
                static_cast<LONG>(x + side), static_cast<LONG>(top + side)};
            HBRUSH brush = CreateSolidBrush(color(text.data() + digits, count, background));
            if (!brush) continue;
            FillRect(dc, &square, brush);
            FrameRect(dc, &square, outline);
            DeleteObject(brush);
            i = after - 1;
        }
    }
    RestoreDC(dc, saved);
    ReleaseDC(view, dc);
}

LRESULT CALLBACK editorProc(HWND view, UINT msg, WPARAM w, LPARAM l, UINT_PTR id, DWORD_PTR) {
    if (msg == WM_NCDESTROY) RemoveWindowSubclass(view, editorProc, id);
    const LRESULT result = DefSubclassProc(view, msg, w, l);
    if (msg == WM_PAINT && enabled && IsWindowVisible(view)) paintSwatches(view);
    return result;
}
void repaint(HWND view) {
    if (view) InvalidateRect(view, nullptr, FALSE);
}
void toggle() {
    enabled = !enabled;
    repaint(npp.primary);
    repaint(npp.secondary);
}
FuncItem commands[] = {{L"Toggle HEX color squares", toggle, 0, false, nullptr}};
}

extern "C" {
__declspec(dllexport) void __cdecl setInfo(NppData data) {
    npp = data;
    SetWindowSubclass(npp.primary, editorProc, SwatchSubclass, 0);
    SetWindowSubclass(npp.secondary, editorProc, SwatchSubclass, 0);
}
__declspec(dllexport) const wchar_t* __cdecl getName() { return L"Inline Color Swatches"; }
__declspec(dllexport) FuncItem* __cdecl getFuncsArray(int* count) {
    *count = 1;
    return commands;
}
__declspec(dllexport) void __cdecl beNotified(const NMHDR* event) {
    constexpr UINT Shutdown = 1009;
    constexpr UINT Modified = 2008;
    if (event->hwndFrom == npp.main && event->code == Shutdown) {
        RemoveWindowSubclass(npp.primary, editorProc, SwatchSubclass);
        RemoveWindowSubclass(npp.secondary, editorProc, SwatchSubclass);
    }
    if (enabled && event->code == Modified &&
        (event->hwndFrom == npp.primary || event->hwndFrom == npp.secondary)) {
        repaint(event->hwndFrom);
    }
}
__declspec(dllexport) LRESULT __cdecl messageProc(UINT, WPARAM, LPARAM) { return TRUE; }
__declspec(dllexport) BOOL __cdecl isUnicode() { return TRUE; }
}
