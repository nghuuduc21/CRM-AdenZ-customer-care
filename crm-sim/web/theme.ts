import { theme, type ThemeConfig } from 'antd';
export const design = (dark: boolean): ThemeConfig => ({
  algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm,
  token: {
    colorPrimary: dark ? '#9597ff' : '#4949ce',
    colorBgLayout: dark ? '#101528' : '#f4f6fc',
    colorBgContainer: dark ? '#1a2139' : '#ffffff',
    colorText: dark ? '#f2f4ff' : '#182443',
    colorTextSecondary: dark ? '#b3bfdd' : '#62708c',
    colorBorderSecondary: dark ? '#303955' : '#e4e9f4',
    fontFamily: '"Segoe UI", Arial, sans-serif',
    fontSize: 14,
    borderRadius: 10,
    padding: 16,
    margin: 16,
    controlHeight: 38,
  },
  components: {
    Card: { borderRadiusLG: 18 },
    Table: { headerBg: dark ? '#252f4b' : '#f7f8fc', cellPaddingBlock: 13 },
    Menu: {
      itemHeight: 42,
      itemBorderRadius: 10,
      itemSelectedBg: dark ? '#333870' : '#eeeefe',
      itemSelectedColor: dark ? '#cacaff' : '#3936b5',
    },
  },
});
