import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { UpdateSettings } from './settings'

const api = vi.hoisted(() => ({ checkUpdate: vi.fn(), installUpdate: vi.fn() }))
vi.mock('@/api', () => ({ desktop: true, api }))

const button = (name: string) => screen.findByRole('button', { name })
beforeEach(() => {
  vi.resetAllMocks()
  render(<UpdateSettings version="0.1.0" />)
})

it('says so when there is no newer version, and can check again', async () => {
  api.checkUpdate.mockResolvedValue(null)
  fireEvent.click(await button('Check for updates'))
  expect(screen.getByRole('button', { name: 'Checking…' })).toBeDisabled()
  expect(await button('Check for updates')).toBeEnabled()
  expect(screen.getByRole('status')).toHaveTextContent('This is the latest version.')
})

it('installs a newer version only when asked, and can try again after a failure', async () => {
  api.checkUpdate.mockResolvedValue('0.2.0')
  api.installUpdate.mockRejectedValueOnce('Could not install the update').mockResolvedValue(undefined)
  fireEvent.click(await button('Check for updates'))
  const install = await button('Update and restart')
  expect(screen.getByRole('status')).toHaveTextContent('Version 0.2.0 is available')
  expect(api.installUpdate).not.toHaveBeenCalled()

  fireEvent.click(install)
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not install the update')
  fireEvent.click(await button('Update and restart'))
  expect(screen.queryByRole('alert')).toBeNull()
  expect(api.installUpdate).toHaveBeenCalledTimes(2)
  await button('Update and restart')
})

it('shows why a check failed', async () => {
  api.checkUpdate.mockRejectedValue('Could not check for updates')
  fireEvent.click(await button('Check for updates'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not check for updates')
  expect(await button('Check for updates')).toBeEnabled()
})
