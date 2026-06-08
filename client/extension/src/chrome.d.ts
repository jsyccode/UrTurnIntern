declare namespace chrome {
  namespace runtime {
    interface LastError {
      message?: string
    }

    const lastError: LastError | undefined

    const onMessage: {
      addListener(
        callback: (
          message: ExtensionMessage,
          sender: unknown,
          sendResponse: (response?: unknown) => void,
        ) => boolean | void,
      ): void
    }

    function sendMessage(
      message: ExtensionMessage,
      callback: (response: unknown) => void,
    ): void
  }

  namespace tabs {
    interface Tab {
      id?: number
      url?: string
      windowId?: number
    }

    function query(
      queryInfo: { active?: boolean; currentWindow?: boolean; url?: string },
      callback: (tabs: Tab[]) => void,
    ): void

    function sendMessage(
      tabId: number,
      message: ExtensionMessage,
      callback: (response: unknown) => void,
    ): void

    function create(
      createProperties: { url: string },
      callback: () => void,
    ): void

    function update(
      tabId: number,
      updateProperties: { active?: boolean; url?: string },
      callback: (tab?: Tab) => void,
    ): void
  }

  namespace windows {
    function update(
      windowId: number,
      updateInfo: { focused: boolean },
      callback: () => void,
    ): void
  }

  namespace scripting {
    function executeScript(
      injection: { target: { tabId: number }; files: string[] },
    ): Promise<unknown[]>
  }
}
