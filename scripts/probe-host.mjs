#!/usr/bin/env node
// 宿主探测：把「本机没有 DSH」与「解析器/安装损坏」分开，供 CI 决定跳过还是失败。
//
//   0 = 宿主可用
//   3 = 明确没有宿主（CI 可跳过需要真实宿主的分组）
//   1 = 显式 DSH_INSTALL_ROOT 指向的锚点不完整（配置错误，不得静默跳过）
//   2 = 探测本身失败（解析器异常等，不得静默跳过）
//
// 只做包解析探测，不 import 宿主代码，也不读取用户 Profile。
import { installRoot, probeHost } from '../plugin/contracts/install-resolver.mjs'

const explicit = typeof process.env.DSH_INSTALL_ROOT === 'string'
  && process.env.DSH_INSTALL_ROOT.trim() !== ''

try {
  const root = installRoot()
  const { missing } = probeHost(root)
  if (missing.length === 0) {
    console.log(`dsh host: ${root}`)
    process.exit(0)
  }
  console.error(`dsh host missing ${missing.join(', ')} in ${root}`)
  process.exit(explicit ? 1 : 3)
} catch (error) {
  console.error(`host probe failed: ${error?.message ?? error}`)
  process.exit(2)
}
