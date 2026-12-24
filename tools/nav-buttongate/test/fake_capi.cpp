// The test's stand-in for libCommonAPI-SomeIP: the real handleProxyReceive, which records what it was given.
#include <vsomeip/vsomeip.hpp>
#include <memory>
extern "C" {
int fake_calls = 0;
const void *fake_last = 0;
}
namespace CommonAPI { namespace SomeIP {
struct Connection { void handleProxyReceive(const std::shared_ptr<vsomeip::message> &m); };
void Connection::handleProxyReceive(const std::shared_ptr<vsomeip::message> &m) { fake_calls++; fake_last = m.get(); }
} }
