# Task 272 — ui-sense aceita o caminho do wasm e dos modelos do MediaPipe

Status: in-progress
Type: feat
Assignee: sidarta-veloso

## Description

Os composables de visão do ui-sense buscam o wasm e os modelos em endereços fixos (jsdelivr e Google), e o de rosto busca o wasm em @latest, diferente do JS fixado. Quem usa o pacote precisa poder servir esses arquivos do próprio servidor, para funcionar sem internet e sem liberar CDN na política de segurança de conteúdo.

## Tasks

- [x] Opções `wasmPath` e `modelAssetPath` no rosto, nos gestos e na pose, com teste
- [x] Endereços padrão exportados, com o wasm fixado na versão do JS também no rosto
- [x] Documentação nas opções e changeset (o ui-sense não tem README)

## Notes

Pedida pelo Metagis (task 013 do OpenSenseUI), que serve o wasm e os modelos pelo próprio app, em `/admin/vision`.
