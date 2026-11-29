# Login V7 — requisitos de homologação

- Preservar credenciais e permissões dos dois projetos Supabase.
- Aceitar e-mail e alias existente Contratos Mundo Novo.
- Exigir senha e TOTP; não substituir MFA por PIN fixo.
- Limitar a cinco falhas por conta, com bloqueio de cinco minutos no servidor.
- Validar sessões aprovadas no servidor e revogar no logout.
- Não publicar dados confidenciais no GitHub Pages; mover para armazenamento privado e aplicar RLS.
- Não promover para main antes de testar acesso direto, falhas, renovação, logout e isolamento entre módulos.
- A interface pública não constitui uma barreira de segurança.
