import { registry } from "./register";

/**
 * 利用者に見せる説明と、nexusに求める権限。
 * URLや公開鍵は利用者ごとに違うので、配置するときにupdaterが決める
 */
export default {
  registry,
  service: {
    name: "hiyocord sample",
    description: "hiyocordのサービスのサンプルです。/sample に応答します",
    permissions: [],
    messageComponentIds: [],
    modalSubmitIds: []
  }
}
