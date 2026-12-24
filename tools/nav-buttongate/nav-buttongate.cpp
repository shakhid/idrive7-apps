// nav-buttongate.so - step 1: only WRITES DOWN what the HMI receives for the iDrive buttons. It changes nothing.
//
// Loaded into the HMI (HmiMain3D) with LD_PRELOAD, the same way as mgu-inputgate.so from cauliflowermossgrape's
// kit (kit/renderd/inputgate): systemd drop-in + boot guard (guard.sh) that leaves the library out after two
// starts in a row where the HMI did not come up healthy with it.
//
// The hook is the same one mgu-inputgate uses: CommonAPI-SomeIP's Connection::handleProxyReceive, every
// notification for the HMI's proxies passes there. This library only looks at the message and passes it on
// untouched (the message object is never written to). Both libraries can be loaded together: each one calls
// the next definition (dlsym RTLD_NEXT).
//
// What is written, to /var/opt/nav-buttongate/log/hmi.log (NAV Probe shows it in its QR events):
//   - every message of service 0xb508 (FrontCCU) except the knob's event 0x8002 (it comes very often):
//     the buttons are expected in event 0x8001; payload bytes in hex, so step 2 knows what to change;
//   - the first time each service/method pair passes the hook (up to 400 pairs): to see whether the buttons
//     reach the HMI through this hook at all, and under which id.
// At most MAX_LINES lines per HMI start and LOG_MAX bytes per file (then .1), so it can never fill the disk.
// Errors are swallowed: nothing here may break the HMI.
#include <vsomeip/vsomeip.hpp>   // compat (v2) API, as used by CommonAPI-SomeIP 3.1.12

#include <dlfcn.h>
#include <fcntl.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <time.h>
#include <unistd.h>

#include <memory>

namespace {

#ifndef NBG_LOG_DIR                       // (the test builds it with its own folder)
#define NBG_LOG_DIR "/var/opt/nav-buttongate/log"
#endif
const char *LOG_DIR = NBG_LOG_DIR;
const char *LOG_FILE = NBG_LOG_DIR "/hmi.log";
const char *LOG_OLD = NBG_LOG_DIR "/hmi.log.1";
const long LOG_MAX = 256 * 1024;
const int MAX_LINES = 5000;
const int MAX_PAIRS = 400;
const unsigned MAX_HEX = 48;               // payload bytes written per line
const uint16_t SVC_CCU = 0xb508, EVT_ROTARY = 0x8002;
const char *SYM = "_ZN9CommonAPI6SomeIP10Connection18handleProxyReceiveERKSt10shared_ptrIN7vsomeip7messageEE";

typedef void (*handle_proxy_receive_t)(void *self, const std::shared_ptr<vsomeip::message> &);
handle_proxy_receive_t g_real;

pthread_mutex_t g_mu = PTHREAD_MUTEX_INITIALIZER;
int g_fd = -1;
bool g_failed;
int g_lines;
uint32_t g_pairs[MAX_PAIRS];
int g_npairs;

// the wall clock in ms, so NAV Probe can put the lines next to its own events
long now_ms()
{
    timespec t; clock_gettime(CLOCK_REALTIME, &t);
    return t.tv_sec * 1000L + t.tv_nsec / 1000000L;
}

// under g_mu
bool open_log()
{
    if (g_fd >= 0) return true;
    if (g_failed) return false;
    struct stat st;
    if (stat(LOG_DIR, &st) != 0) { g_failed = true; return false; }   // guard.sh makes it; not there: no log
    if (stat(LOG_FILE, &st) == 0 && st.st_size > LOG_MAX) rename(LOG_FILE, LOG_OLD);
    g_fd = open(LOG_FILE, O_WRONLY | O_CREAT | O_APPEND | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK, 0644);
    if (g_fd < 0) { g_failed = true; return false; }
    fchmod(g_fd, 0644);                    // NAV Probe (another user) reads it, whatever the HMI's umask is
    return true;
}

// under g_mu
void write_line(const char *s, size_t n)
{
    if (g_lines >= MAX_LINES || !open_log()) return;
    if (++g_lines == MAX_LINES) {
        static const char cap[] = "-- line limit reached, nothing more until the next start\n";
        ssize_t r = write(g_fd, cap, sizeof cap - 1); (void)r;
        return;
    }
    struct stat st;
    if (fstat(g_fd, &st) == 0 && st.st_size > LOG_MAX) {   // full: start a new file, keep one old
        close(g_fd); g_fd = -1;
        rename(LOG_FILE, LOG_OLD);
        if (!open_log()) return;
    }
    ssize_t r = write(g_fd, s, n); (void)r;
}

void log_text(const char *s)
{
    char buf[160];
    int n = snprintf(buf, sizeof buf, "%ld %s\n", now_ms(), s);
    if (n <= 0) return;
    if (n >= int(sizeof buf)) n = sizeof buf - 1;
    pthread_mutex_lock(&g_mu);
    write_line(buf, size_t(n));
    pthread_mutex_unlock(&g_mu);
}

// "new" = the first time this pair passes the hook, "ccu" = a FrontCCU message
void log_msg(const char *what, const std::shared_ptr<vsomeip::message> &msg, bool bytes)
{
    char buf[64 + 3 * MAX_HEX];
    std::shared_ptr<const vsomeip::payload> pl = msg->get_payload();   // read only
    uint32_t len = pl ? pl->get_length() : 0;
    int n = snprintf(buf, sizeof buf, "%ld %s %04x.%04x t%02x i%04x len %u", now_ms(), what,
                     unsigned(msg->get_service()), unsigned(msg->get_method()),
                     unsigned(msg->get_message_type()), unsigned(msg->get_instance()), unsigned(len));
    if (n <= 0 || n >= int(sizeof buf)) return;
    if (bytes && pl && len) {
        const uint8_t *d = pl->get_data();
        buf[n++] = ':';
        for (uint32_t i = 0; d && i < len && i < MAX_HEX && n + 4 < int(sizeof buf); i++)
            n += snprintf(buf + n, sizeof buf - n, " %02x", d[i]);
        if (len > MAX_HEX && n + 5 < int(sizeof buf)) { memcpy(buf + n, " ...", 4); n += 4; }
    }
    buf[n++] = '\n';
    pthread_mutex_lock(&g_mu);
    write_line(buf, size_t(n));
    pthread_mutex_unlock(&g_mu);
}

// true the first time a pair is seen (and while the table has room)
bool first_seen(uint16_t svc, uint16_t m)
{
    uint32_t key = uint32_t(svc) << 16 | m;
    bool fresh = false;
    pthread_mutex_lock(&g_mu);
    int i = 0;
    while (i < g_npairs && g_pairs[i] != key) i++;
    if (i == g_npairs && g_npairs < MAX_PAIRS) { g_pairs[g_npairs++] = key; fresh = true; }
    pthread_mutex_unlock(&g_mu);
    return fresh;
}

void look(const std::shared_ptr<vsomeip::message> &msg)
{
    if (!msg) return;
    uint16_t svc = msg->get_service(), m = msg->get_method();
    bool ccu = svc == SVC_CCU && m != EVT_ROTARY;
    if (first_seen(svc, m)) log_msg("new", msg, svc == SVC_CCU);
    else if (ccu) log_msg("ccu", msg, true);
}

}  // namespace

// For a look in /proc/<HMI>/maps: what this library is and that it only writes down.
extern "C" __attribute__((visibility("default"), used))
const char nav_buttongate_mode[] = "nav-buttongate 0.1.0: log only";

extern "C" void _ZN9CommonAPI6SomeIP10Connection18handleProxyReceiveERKSt10shared_ptrIN7vsomeip7messageEE(
    void *self, const std::shared_ptr<vsomeip::message> &msg)
{
    if (!g_real) g_real = reinterpret_cast<handle_proxy_receive_t>(dlsym(RTLD_NEXT, SYM));
    try { look(msg); } catch (...) { /* never break the HMI */ }
    if (g_real) g_real(self, msg);
}

__attribute__((constructor)) static void init()
{
    g_real = reinterpret_cast<handle_proxy_receive_t>(dlsym(RTLD_NEXT, SYM));
    char s[96];
    snprintf(s, sizeof s, "start nav-buttongate 0.1.0 pid %d hook %s", int(getpid()), g_real ? "ok" : "MISSING");
    log_text(s);
}
