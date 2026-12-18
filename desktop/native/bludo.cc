#include <node_api.h>
#include <cstdlib>
#include <memory>
#include <string>

extern "C" void *bludo_run(const void *, size_t, size_t *, int *);

struct Work {
  napi_async_work task;
  napi_deferred result;
  std::string input;
  void *output = nullptr;
  size_t size = 0;
  int failed = 0;
};

static void execute(napi_env, void *data) {
  auto work = static_cast<Work *>(data);
  work->output = bludo_run(work->input.data(), work->input.size(), &work->size, &work->failed);
}

static void complete(napi_env env, napi_status status, void *data) {
  std::unique_ptr<Work> work(static_cast<Work *>(data));
  napi_value value;
  if (status != napi_ok || work->failed) {
    napi_value message;
    if (work->output) napi_create_string_utf8(env, static_cast<char *>(work->output), work->size, &message);
    else napi_create_string_utf8(env, "Не удалось обработать фото.", NAPI_AUTO_LENGTH, &message);
    napi_create_error(env, nullptr, message, &value);
    napi_reject_deferred(env, work->result, value);
  } else {
    napi_create_buffer_copy(env, work->size, work->output, nullptr, &value);
    napi_resolve_deferred(env, work->result, value);
  }
  free(work->output);
  napi_delete_async_work(env, work->task);
}

static napi_value request(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argument;
  size_t size = 0;
  if (napi_get_cb_info(env, info, &argc, &argument, nullptr, nullptr) != napi_ok || argc != 1 ||
      napi_get_value_string_utf8(env, argument, nullptr, 0, &size) != napi_ok) {
    napi_throw_type_error(env, nullptr, "Ожидается запрос к фотодневнику.");
    return nullptr;
  }

  auto work = std::make_unique<Work>();
  work->input.resize(size + 1);
  napi_get_value_string_utf8(env, argument, work->input.data(), work->input.size(), &size);
  work->input.resize(size);
  napi_value promise, name;
  napi_create_promise(env, &work->result, &promise);
  napi_create_string_utf8(env, "Bludo", NAPI_AUTO_LENGTH, &name);
  if (napi_create_async_work(env, nullptr, name, execute, complete, work.get(), &work->task) != napi_ok) {
    napi_throw_error(env, nullptr, "Не удалось запустить обработку фото.");
    return nullptr;
  }
  if (napi_queue_async_work(env, work->task) != napi_ok) {
    napi_delete_async_work(env, work->task);
    napi_throw_error(env, nullptr, "Не удалось запустить обработку фото.");
    return nullptr;
  }
  work.release();
  return promise;
}

NAPI_MODULE_INIT() {
  napi_value handler;
  napi_create_function(env, "request", NAPI_AUTO_LENGTH, request, nullptr, &handler);
  napi_set_named_property(env, exports, "request", handler);
  return exports;
}
