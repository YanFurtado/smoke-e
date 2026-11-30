import { fireEvent, render, screen } from '@testing-library/react'
import { SenhaSupervisor } from './SenhaSupervisor'

const AUTORIZADORES = [
  { usuario: 'carla', nome: 'Carla', perfil: 'Supervisor de caixa' },
  { usuario: 'lucas', nome: 'Lucas', perfil: 'Administrador' },
]

describe('SenhaSupervisor', () => {
  it('mostra o motivo, começa na senha e confirma com usuario e senha', () => {
    const aoConfirmar = vi.fn()
    render(<SenhaSupervisor aberta motivo="Desconto de 8% acima do limite de 5%" autorizadores={AUTORIZADORES} aoConfirmar={aoConfirmar} aoCancelar={() => {}} />)
    expect(screen.getByText('Desconto de 8% acima do limite de 5%')).toBeInTheDocument()
    const senha = screen.getByLabelText('Senha de Carla')
    expect(senha).toHaveFocus()
    fireEvent.change(senha, { target: { value: '1234' } })
    fireEvent.submit(senha.closest('form')!)
    expect(aoConfirmar).toHaveBeenCalledWith('carla', '1234')
  })

  it('setas trocam quem autoriza mesmo com o foco na senha', () => {
    const aoConfirmar = vi.fn()
    render(<SenhaSupervisor aberta motivo="Cancelar cupom" autorizadores={AUTORIZADORES} aoConfirmar={aoConfirmar} aoCancelar={() => {}} />)
    const senha = screen.getByLabelText('Senha de Carla')
    fireEvent.keyDown(senha, { key: 'ArrowDown' })
    expect(screen.getByLabelText('Senha de Lucas')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Lucas/ })).toHaveAttribute('aria-selected', 'true')
    fireEvent.change(screen.getByLabelText('Senha de Lucas'), { target: { value: '9999' } })
    fireEvent.click(screen.getByRole('button', { name: /Autorizar/ }))
    expect(aoConfirmar).toHaveBeenCalledWith('lucas', '9999')
  })

  it('não confirma sem senha; Esc cancela', () => {
    const aoConfirmar = vi.fn()
    const aoCancelar = vi.fn()
    render(<SenhaSupervisor aberta motivo="Sangria" autorizadores={AUTORIZADORES} aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />)
    expect(screen.getByRole('button', { name: /Autorizar/ })).toBeDisabled()
    fireEvent.submit(screen.getByLabelText('Senha de Carla').closest('form')!)
    expect(aoConfirmar).not.toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(aoCancelar).toHaveBeenCalledTimes(1)
  })

  it('erro limpa a senha e aparece no campo; sem lista pede o usuário', () => {
    const { rerender } = render(<SenhaSupervisor aberta motivo="Sangria" aoConfirmar={() => {}} aoCancelar={() => {}} />)
    expect(screen.getByLabelText('Usuário')).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: '11' } })
    rerender(<SenhaSupervisor aberta motivo="Sangria" erro="Senha incorreta" aoConfirmar={() => {}} aoCancelar={() => {}} />)
    expect(screen.getByText('Senha incorreta')).toBeInTheDocument()
    expect(screen.getByLabelText('Senha')).toHaveValue('')
    expect(screen.getByLabelText('Senha')).toHaveAttribute('aria-invalid', 'true')
  })
})
